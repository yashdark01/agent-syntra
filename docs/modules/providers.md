# Module Guide: `@syntra/providers` (`packages/providers`)

`@syntra/providers` implements concrete vendor adapters for the `LLMProvider` contract from `@syntra/core`. No vendor SDK types (`OpenAI`, `Anthropic`, `GoogleGenAI`) leak outside this package.

---

## 1. Internal Module Architecture

```mermaid
flowchart TD
    Entry["packages/providers/src/index.ts"] --> Reg["registry/provider-registry.ts\nProviderRegistry"]
    Entry --> Retry["retry-helper.ts\nexecuteWithProviderRetry"]
    Entry --> OpenAICompat["openai/openai-compatible.ts\ntoOpenAIMessages, toOpenAITools, OpenAIToolCallAccumulator"]

    Entry --> OpenAI["openai/openai-provider.ts\nOpenAIProvider"]
    Entry --> Groq["groq/groq-provider.ts\nGroqProvider"]
    Entry --> Ollama["ollama/ollama-provider.ts\nOllamaProvider"]
    Entry --> Anthropic["anthropic/anthropic-provider.ts\nAnthropicProvider"]
    Entry --> Gemini["gemini/gemini-provider.ts + gemini-models.ts\nGeminiProvider"]
    Entry --> Mock["mock/mock-provider.ts\nMockLLMProvider"]

    OpenAI & Groq & Ollama --> OpenAICompat
    OpenAI & Groq & Ollama & Anthropic & Gemini --> Retry
```

---

## 2. File-by-File Breakdown

| File | Responsibility |
| :--- | :--- |
| `src/registry/provider-registry.ts` | Case-insensitive `register()`, `get()`, `tryGet()`, `has()`, `list()`, `listIds()` |
| `src/retry-helper.ts` | Wraps `@syntra/shared`'s `withRetry` using `mapError(err).isRetryable` (default 3 attempts, 300ms initial backoff) |
| `src/openai/openai-compatible.ts` | Shared translator for OpenAI-compatible chat APIs (`OpenAI`, `Groq`, `Ollama`), including JSON argument parsing and streamed delta tool-call reassembly |
| `src/openai/openai-provider.ts` | Adapter for `gpt-4o`, `gpt-4o-mini`, `o1`, `o3-mini` |
| `src/groq/groq-provider.ts` | OpenAI-compatible client pointed at `https://api.groq.com/openai/v1` for `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `mixtral-8x7b-32768`, `gemma2-9b-it` |
| `src/ollama/ollama-provider.ts` | Local adapter resolving `OLLAMA_BASE_URL` / `OLLAMA_HOST`, hitting `/api/tags` (3s timeout) for live model discovery and `/v1` for chat completions |
| `src/anthropic/anthropic-provider.ts` | Uses `@anthropic-ai/sdk`; validates keys via `client.models.list({ limit: 1 })`; converts `tool_use` / `tool_result` blocks |
| `src/gemini/gemini-provider.ts` & `gemini-models.ts` | Uses `@google/genai`; maps retired 1.5/2.0 model IDs to current models (`gemini-3.8-flash`, `gemini-2.5-flash`, `gemini-2.5-pro`); handles `functionCall` / `functionResponse` parts |
| `src/mock/mock-provider.ts` | Deterministic offline provider supporting chunk delay simulation, fixed errors, `fixedToolCalls`, and dynamic `responseHandler` callbacks |
| `src/contracts/provider-contract.ts` | Shared Vitest suite (`describeProviderContract`) verifying every adapter obeys the core contract |

---

## 3. Streaming Tool-Call Reassembly (`OpenAIToolCallAccumulator`)

OpenAI, Groq, and Ollama stream tool call JSON arguments across multiple chunks indexed by `delta.tool_calls[i].index`. `OpenAIToolCallAccumulator` stitches them cleanly before yielding `{ type: 'tool.call', call }`:

```mermaid
sequenceDiagram
    participant SSE as Vendor SSE Chunks
    participant Acc as OpenAIToolCallAccumulator
    participant Caller as AgentRuntime

    SSE-->>Acc: Chunk 1: { index: 0, id: "call_1", function: { name: "read_", arguments: "{\"path\":" } }
    SSE-->>Acc: Chunk 2: { index: 0, function: { name: "file", arguments: "\"package.json\"}" } }
    Note over Acc: Stream ends -> finalize() sorts by index and parses JSON safely
    Acc-->>Caller: yield { type: "tool.call", call: { id: "call_1", name: "read_file", arguments: { path: "package.json" } } }
```

---

## 4. Error Normalization Matrix

| Vendor Failure | Mapped Syntra Error (`@syntra/core`) | `isRetryable` | CLI Recovery Hint |
| :--- | :--- | :--- | :--- |
| HTTP `401` / `403` / invalid key | `AuthenticationError` | `false` | `Configure your API key with syntra init` |
| HTTP `429` / quota exceeded | `RateLimitError` | `true` | Retried up to 3x, then suggests `/provider` |
| HTTP `500`–`529` / `ECONNREFUSED` | `ProviderUnavailableError` | `true` | Retried up to 3x, then surfaces clean message |
| HTTP `400` context/token limit | `ContextLengthError` | `false` | Shows clean message |
| HTTP `404` retired model | `InvalidRequestError` (`statusCode: 404`) | `false` | `Pick a current model with /model` |
| `AbortSignal` / `AbortError` | `CancellationError` | `false` | Rolls back turn & prints `✗ Generation cancelled.` |
