# Syntra Provider Architecture Guide

This guide explains how `@syntra/providers` connects Syntra's vendor-neutral core to **6 LLM providers** (`OpenAI`, `Anthropic`, `Gemini`, `Groq`, `Ollama`, and `MockLLMProvider`) with unified streaming, tool calling, retries, and error mapping.

---

## 1. Supported Providers Overview

| Adapter Class | `id` | Transport / SDK | Auth Source | Tool Calling |
| :--- | :--- | :--- | :--- | :--- |
| `OpenAIProvider` | `openai` | Official `openai` SDK | `OPENAI_API_KEY` or store | Yes (`toOpenAIFunction`) |
| `AnthropicProvider` | `anthropic` | `@anthropic-ai/sdk` | `ANTHROPIC_API_KEY` or store | Yes (`toAnthropicTool`) |
| `GeminiProvider` | `gemini` | `@google/genai` | `GEMINI_API_KEY` or store | Yes (`toGeminiFunctionDeclaration`) |
| `GroqProvider` | `groq` | `openai` SDK (`api.groq.com/openai/v1`) | `GROQ_API_KEY` or store | Yes (`toOpenAIFunction`) |
| `OllamaProvider` | `ollama` | `openai` SDK (`OLLAMA_BASE_URL` / `OLLAMA_HOST` + `/v1`) | None (local daemon) | Yes (model-dependent, e.g. `qwen3:4b`) |
| `MockLLMProvider` | `mock` | In-memory deterministic generator | None (offline test) | Yes (`fixedToolCalls` / `responseHandler`) |

---

## 2. Adapter Layer Architecture

```mermaid
flowchart TD
    Core["@syntra/core\nLLMProvider Contract + Tool Schema Converters"] --> Reg["ProviderRegistry\n(case-insensitive lookup)"]

    Reg --> OAI["OpenAIProvider"]
    Reg --> GRQ["GroqProvider"]
    Reg --> OLL["OllamaProvider"]
    Reg --> ANT["AnthropicProvider"]
    Reg --> GEM["GeminiProvider"]
    Reg --> MCK["MockLLMProvider"]

    OAI --> Compat["openai-compatible.ts\ntoOpenAIMessages / toOpenAITools / OpenAIToolCallAccumulator"]
    GRQ --> Compat
    OLL --> Compat

    OAI & GRQ & OLL & ANT & GEM --> Retry["executeWithProviderRetry\n(withRetry from @syntra/shared)"]
    ANT --> AntSDK["@anthropic-ai/sdk"]
    GEM --> GemSDK["@google/genai + gemini-models.ts"]
    Compat --> OpenAISDK["openai SDK"]
```

---

## 3. Request & Tool Translation Across Vendors

Different AI APIs represent messages, tools, and tool results differently. Here is how Syntra translates one canonical `LLMMessage[]` + `ToolDefinition[]` across the three SDK families:

### Canonical Syntra Messages (`@syntra/core`)
```json
[
  { "role": "system", "content": "Be concise." },
  { "role": "user", "content": "Check README.md" },
  {
    "role": "assistant",
    "content": "",
    "toolCalls": [{ "id": "call_1", "name": "read_file", "arguments": { "path": "README.md" } }]
  },
  {
    "role": "tool",
    "name": "read_file",
    "toolCallId": "call_1",
    "content": "# Syntra"
  }
]
```

### How Each Family Translates It

| Syntra Concept | OpenAI / Groq / Ollama (`openai-compatible.ts`) | Anthropic (`AnthropicProvider`) | Gemini (`GeminiProvider`) |
| :--- | :--- | :--- | :--- |
| System message | `{ role: "system", content }` | Top-level `system` string (joined by `\n\n`) | `config.systemInstruction` string |
| Tool definitions | `tools: [{ type: "function", function: { name, description, parameters } }]` | `tools: [{ name, description, input_schema }]` | `config.tools: [{ functionDeclarations: [{ name, description, parametersJsonSchema }] }]` |
| Assistant tool request | `{ role: "assistant", content: null, tool_calls: [...] }` | `{ role: "assistant", content: [{ type: "tool_use", id, name, input }] }` | `{ role: "model", parts: [{ functionCall: { id, name, args } }] }` |
| Tool execution result | `{ role: "tool", tool_call_id, content }` | `{ role: "user", content: [{ type: "tool_result", tool_use_id, content }] }` | `{ role: "user", parts: [{ functionResponse: { id, name, response: { output } } }] }` |

Notice a key subtle detail handled automatically by `AnthropicProvider` and `GeminiProvider`: if the model invokes multiple tools in parallel in one turn, consecutive `role: 'tool'` messages are **merged into a single `user` message** containing multiple `tool_result` or `functionResponse` blocks so strict turn-alternation APIs never reject parallel tool calls!

---

## 4. Retry & Pre-Stream Error Handling Flow

```mermaid
sequenceDiagram
    participant Caller as AgentRuntime
    participant Adapter as Provider Adapter
    participant Retry as executeWithProviderRetry
    participant Vendor as Vendor API

    Caller->>Adapter: stream(request)
    Adapter-->>Caller: { type: "response.started" }
    Adapter->>Retry: connect stream / create completion

    Retry->>Vendor: Attempt 1
    Vendor-->>Retry: HTTP 429 Rate Limit
    Retry->>Adapter: mapError(err).isRetryable === true
    Note over Retry: Sleep exponential backoff + jitter
    Retry->>Vendor: Attempt 2
    Vendor-->>Retry: 200 OK (SSE Stream)
    Retry-->>Adapter: streamResponse

    loop Stream Chunks
        Adapter-->>Caller: content.delta / tool.call / usage
    end
    Adapter-->>Caller: response.completed
```

Important safety rule: `executeWithProviderRetry` wraps `generate()` and the **initial `stream()` request setup** only. Once tokens begin streaming to the user's terminal, Syntra never silently restarts mid-sentence.

---

## 5. Gemini Model Aliasing & Ollama Normalization

- **Gemini Aliasing (`packages/providers/src/gemini/gemini-models.ts`)**: Retired IDs (such as `gemini-2.0-flash` or `gemini-1.5-pro`) and `models/...` prefixes are automatically resolved to current replacements (`GEMINI_DEFAULT_MODEL = 'gemini-3.8-flash'`, `'gemini-2.5-pro'`). `ChatSession` also persists migrated defaults back to `config.json`.
- **Ollama URL Resolution (`packages/providers/src/ollama/ollama-provider.ts`)**: Reads `options.baseURL ?? process.env.OLLAMA_BASE_URL ?? process.env.OLLAMA_HOST ?? 'http://127.0.0.1:11434'`, prepends `http://` if omitted, appends `/v1` for the OpenAI-compatible chat endpoint, uses `/api/tags` with a `3000 ms` `AbortSignal.timeout` for health & dynamic model discovery, and passes `stream_options: { include_usage: true }`.

---

## 6. Adding a New Provider Adapter

Adding a new provider never requires touching `@syntra/core` or `ChatSession`:

1. Create `packages/providers/src/<vendor>/<vendor>-provider.ts` implementing `LLMProvider` (`id`, `displayName`, `generate`, `stream`, `validateCredentials`, `listModels`).
2. Reuse `executeWithProviderRetry` (`packages/providers/src/retry-helper.ts`) and — if OpenAI-compatible — reuse `openai-compatible.ts` (`toOpenAIMessages`, `toOpenAITools`, `extractOpenAIToolCalls`, `OpenAIToolCallAccumulator`).
3. Export the class from `packages/providers/src/index.ts`.
4. Register it in `apps/cli/src/index.ts`, `commands/chat.ts`, `commands/init.ts`, and `onboarding/onboarding-wizard.ts`.
5. Run `describeProviderContract` in `tests/contract.test.ts` plus adapter unit tests in `tests/providers-adapters.test.ts`.
