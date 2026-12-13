# Syntra System Architecture Overview

Syntra is a **local-first autonomous agent runtime and terminal platform**. It is structured as a strict Clean Architecture monorepo so each layer has a single responsibility and zero vendor lock-in.

This document walks beginners and contributors through:
1. Package dependency rules (why inner layers never import outer layers)
2. Complete Phase 1 + Phase 2 component diagram
3. User journey and multi-turn streaming + tool-calling sequence diagrams
4. Concrete JSON request/response data flow from keystroke to API and back

---

## 1. Clean Architecture Dependency Rule

Dependencies always point **inward**. `@syntra/core` and `@syntra/shared` know nothing about OpenAI, Anthropic, Commander.js, or terminal colors.

```mermaid
flowchart LR
    CLI["apps/cli (@syntra/cli)\nTerminal UI, REPL, Commands"] --> Providers["packages/providers (@syntra/providers)\nVendor SDK Adapters"]
    CLI --> Config["packages/config (@syntra/config)\nConfig & Encrypted Secrets"]
    CLI --> Core["packages/core (@syntra/core)\nContracts, Tools, Permissions, AgentRuntime"]
    CLI --> Shared["packages/shared (@syntra/shared)\nRetry, Redaction, Logger"]

    Providers --> Core
    Providers --> Config
    Providers --> Shared
    Config --> Core
    Core --> Shared
```

Why this matters for beginners:
- If you want to swap the terminal CLI for a desktop GUI or web server later, **`@syntra/core`, `@syntra/providers`, and `@syntra/config` do not need to change**.
- If you want to test agent loops offline without paying for API tokens, `MockLLMProvider` implements the exact same `LLMProvider` interface as OpenAI or Anthropic.

---

## 2. Full Component Architecture (Phase 1 + Phase 2)

```mermaid
flowchart TD
    subgraph Presentation ["Presentation Layer (apps/cli)"]
        CLI["index.ts (Commander.js Router)"]
        Wizard["OnboardingWizard (syntra init)"]
        ChatCmd["runChatSession (commands/chat.ts)"]
        Session["ChatSession (REPL & History)"]
        Slash["SlashCommandHandler (/help, /model, /provider...)"]
        Input["TerminalInput (Raw Keypress Editor + Tab Cycling)"]
        Renderer["TerminalRenderer (StreamingMarkdownFormatter + BoxFrame)"]
        PermPrompt["TerminalPermissionPrompt (Interactive Approval)"]
    end

    subgraph CoreDomain ["Core Domain & Agent Runtime (@syntra/core)"]
        Agent["AgentRuntime (Multi-turn Loop)"]
        Dup["DuplicateCallDetector"]
        Executor["ToolExecutor"]
        RegistryTools["ToolRegistry (9 Builtin Tools)"]
        PermEngine["PermissionEngine"]
        Workspace["resolveSafeWorkspacePath (fs.realpath Boundary)"]
        Contracts["LLMProvider / LLMRequest / LLMStreamEvent / LLMError"]
    end

    subgraph ConfigSecurity ["Config & Shared (@syntra/config & @syntra/shared)"]
        ConfigMgr["ConfigManager (~/.syntra/config.json)"]
        Creds["CompositeCredentialStore (Env > AES-256-GCM File)"]
        Retry["withRetry (Exponential Backoff + Jitter)"]
        Redact["redactString / sanitizeMetadata"]
    end

    subgraph ProvidersLayer ["Provider Adapters (@syntra/providers)"]
        Reg["ProviderRegistry"]
        RetryHelper["executeWithProviderRetry"]
        OpenAICompat["openai-compatible.ts (Message & Tool Mapping)"]
        Adapters["OpenAIProvider / GroqProvider / OllamaProvider\nAnthropicProvider / GeminiProvider / MockLLMProvider"]
    end

    CLI --> Wizard
    CLI --> ChatCmd
    ChatCmd --> Session
    Session --> Input
    Session --> Renderer
    Session --> Slash
    Session --> Agent

    Agent --> Dup
    Agent --> Executor
    Agent --> Reg
    Executor --> RegistryTools
    Executor --> PermEngine
    PermEngine --> PermPrompt
    RegistryTools --> Workspace

    Reg --> Adapters
    Adapters --> RetryHelper
    RetryHelper --> Retry
    Adapters --> OpenAICompat
    Adapters -.->|implements| Contracts
    Adapters --> Creds
    Wizard --> ConfigMgr
    Wizard --> Creds
    Renderer --> Redact
```

---

## 3. User Flow: From `syntra` Launch to Autonomous Reply

```mermaid
flowchart TD
    Start(["User runs syntra"]) --> Configured{"config.json valid\nand active provider\nhas credentials?"}
    Configured -->|No| Onboard["Run OnboardingWizard\nSelect providers, validate key, pick default model"]
    Onboard --> Banner
    Configured -->|Yes| Banner["Show Welcome Banner\n(Provider, Model, Workspace)"]

    Banner --> Prompt["Wait for prompt in TerminalInput"]
    Prompt --> CheckSlash{"Starts with / ?"}
    CheckSlash -->|Yes| SlashCmd["Run SlashCommandHandler\n(/help, /provider, /model, /status, /clear, /exit)"]
    SlashCmd -->|Continue| Prompt
    SlashCmd -->|Exit| End(["Close stdin & exit 0"])

    CheckSlash -->|No| UserTurn["Push user message & call AgentRuntime.streamTurn()"]
    UserTurn --> ModelStream["Provider streams response.started, deltas, tool.call"]
    ModelStream --> HasTools{"Model requested\ntools?"}
    HasTools -->|No| FinishTurn["Render completion, save assistant message"]
    FinishTurn --> Prompt

    HasTools -->|Yes| CheckPerm["PermissionEngine checks risk\n(read=allow, write/execute=ask user)"]
    CheckPerm --> RunTool["ToolExecutor runs tool inside WorkspaceBoundary"]
    RunTool --> AppendTool["Append role='tool' result and loop back to model"]
    AppendTool --> ModelStream
```

---

## 4. End-to-End Streaming & Tool-Calling Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer
    participant Input as TerminalInput
    participant Chat as ChatSession
    participant Runtime as AgentRuntime
    participant Provider as LLMProvider Adapter
    participant Perm as PermissionEngine
    participant Exec as ToolExecutor
    participant Renderer as TerminalRenderer

    User->>Input: "Inspect package.json and summarize"
    Input-->>Chat: prompt string
    Chat->>Chat: Push { role: "user", content }
    Chat->>Runtime: streamTurn({ provider, model, messages, tools, signal })

    Runtime->>Provider: stream(LLMRequest with tools)
    Provider-->>Runtime: { type: "response.started" }
    Runtime-->>Chat: response.started
    Chat->>Renderer: renderAgentHeader() -> "◆ Syntra"

    Provider-->>Runtime: { type: "tool.call", call: { id: "c1", name: "read_file", arguments: { path: "package.json" } } }
    Provider-->>Runtime: { type: "response.completed", response: { toolCalls: [...] } }

    Runtime->>Exec: execute(call, { workspaceRoot, callId: "c1" })
    Exec->>Perm: authorize({ toolName: "read_file", risk: "read", input })
    Perm-->>Exec: "allow"
    Exec-->>Runtime: { ok: true, output: "1: { \"name\": \"syntra-monorepo\"... }" }
    Runtime-->>Chat: tool.started / tool.completed
    Chat->>Renderer: "⚙ read_file..." -> "✓ read_file"

    Runtime->>Provider: stream(messages + assistant(toolCalls) + tool(result))
    loop Live Prose & Code Tokens
        Provider-->>Runtime: { type: "content.delta", delta: "..." }
        Runtime-->>Chat: content.delta
        Chat->>Renderer: renderDelta(delta) -> live stdout / framed code
    end
    Provider-->>Runtime: { type: "usage", usage }
    Provider-->>Runtime: { type: "response.completed", response }
    Runtime-->>Chat: response.completed
    Chat->>Renderer: renderCompletionEnd()
    Chat->>Chat: Persist assistant & tool messages in session history
```

---

## 5. Step-by-Step Data Flow Example (JSON Payloads)

Here is how data actually looks at each boundary during the sequence above:

### Step A — Normalized Request (`ChatSession` → `AgentRuntime` → `LLMProvider`)
```json
{
  "model": "gpt-4o",
  "messages": [
    { "role": "user", "content": "What version is in package.json?" }
  ],
  "tools": [
    {
      "name": "read_file",
      "description": "Read UTF-8 text contents of a file inside the workspace, with optional 1-based line slicing.",
      "parameters": {
        "type": "object",
        "properties": {
          "path": { "type": "string" }
        },
        "required": ["path"],
        "additionalProperties": false
      }
    }
  ]
}
```

### Step B — Provider Emits Tool Request (`LLMStreamEvent`)
```json
{
  "type": "tool.call",
  "call": {
    "id": "call_abc123",
    "name": "read_file",
    "arguments": { "path": "package.json" }
  }
}
```

### Step C — Tool Execution Result (`ToolExecutor` → `AgentRuntime`)
```json
{
  "ok": true,
  "output": "1: {\n2:   \"name\": \"syntra-monorepo\",\n3:   \"version\": \"0.1.0\"",
  "metadata": { "path": "package.json", "startLine": 1, "endLine": 28, "totalLines": 28 }
}
```

### Step D — Follow-Up Messages Appended for Turn 2
`AgentRuntime` appends both the assistant's tool request and the tool result before calling `provider.stream()` again:
```json
[
  { "role": "user", "content": "What version is in package.json?" },
  {
    "role": "assistant",
    "content": "",
    "toolCalls": [
      { "id": "call_abc123", "name": "read_file", "arguments": { "path": "package.json" } }
    ]
  },
  {
    "role": "tool",
    "name": "read_file",
    "toolCallId": "call_abc123",
    "content": "1: {\n2:   \"name\": \"syntra-monorepo\",\n3:   \"version\": \"0.1.0\"..."
  }
]
```

### Step E — Final Completion (`LLMStreamEvent`)
```json
{
  "type": "response.completed",
  "response": {
    "content": "The version in `package.json` is `0.1.0`.",
    "model": "gpt-4o",
    "provider": "openai",
    "usage": { "inputTokens": 240, "outputTokens": 18, "totalTokens": 258 }
  }
}
```

---

## 6. Error Handling & Cancellation

- **Normalized Domain Errors (`@syntra/core`)**: Vendor SDK exceptions are caught inside each adapter (`mapError()`) and mapped to `AuthenticationError` (`401`), `RateLimitError` (`429`, `isRetryable: true`), `ProviderUnavailableError` (`5xx` / connection refused, `isRetryable: true`), `ContextLengthError` (`400`), `InvalidRequestError` (`400`/`404`), or `CancellationError`.
- **Automatic Retries**: `executeWithProviderRetry` retries transient `429` / `5xx` errors before streaming begins (up to `3` attempts with exponential backoff and jitter).
- **Turn Rollback**: When `Ctrl+C` aborts an in-flight request OR a provider throws an error before completing, `ChatSession.dropUnansweredUserTurn()` removes the trailing unanswered `user` message so subsequent prompts never produce invalid `[user, user]` sequences.
- **Secret Redaction**: `redactString()` masks recognizable keys (`sk-`, `sk-ant-`, `AIzaSy`, `gsk_`, `Bearer ...`) in error output and `--debug` stack traces.
