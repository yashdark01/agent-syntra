# Module Guide: `@syntra/core` (`packages/core`)

`@syntra/core` is the heart of Syntra. It defines all vendor-neutral domain contracts, domain errors, the workspace boundary, the tool system, the permission engine, and `AgentRuntime`. It has **zero dependencies** on OpenAI, Anthropic, Google Gen AI, or CLI libraries (depending only on `@syntra/shared` and Node built-ins for workspace I/O).

---

## 1. Internal Module Architecture

```mermaid
flowchart TD
    Index["packages/core/src/index.ts"] --> Types["types/\nprovider, message, request, model, usage, tool, agent"]
    Index --> Events["events/stream-events.ts\nLLMStreamEvent union"]
    Index --> Errors["errors/domain-errors.ts\nLLMError hierarchy & WorkspaceBoundaryError"]
    Index --> WS["workspace/\nboundary.ts + filesystem.ts"]
    Index --> Tools["tools/\nToolRegistry, ToolExecutor, schema-converter, diff, 9 builtins"]
    Index --> Perms["permissions/\nPermissionEngine, StaticPermissionAuthorizer"]
    Index --> Agent["agent/\nAgentRuntime, DuplicateCallDetector"]

    Agent --> Executor["ToolExecutor"]
    Agent --> Dup["DuplicateCallDetector"]
    Executor --> Registry["ToolRegistry"]
    Executor --> PermEngine["PermissionEngine"]
    Tools --> WS
```

---

## 2. Submodules & Responsibilities

| Directory | Key Exports | What Beginners Need to Know |
| :--- | :--- | :--- |
| `src/types/` | `LLMProvider`, `LLMMessage`, `LLMRequest`, `LLMResponse`, `ModelInfo`, `TokenUsage`, `Tool`, `ToolCall`, `ToolResult`, `AgentRunConfig` | Pure TypeScript interfaces — no runtime code. Every layer speaks this common language. |
| `src/events/` | `LLMStreamEvent` | Discriminated union (`type`) of all 8 stream event shapes (`response.started`, `content.delta`, `usage`, `tool.call`, `tool.started`, `tool.completed`, `response.completed`, `response.error`). |
| `src/errors/` | `LLMError`, `AuthenticationError`, `RateLimitError`, `ProviderUnavailableError`, `InvalidConfigurationError`, `ContextLengthError`, `InvalidRequestError`, `CancellationError`, `WorkspaceBoundaryError` | Normalized errors with `statusCode`, `isRetryable`, `provider`, and `toUserMessage()`. |
| `src/workspace/` | `createWorkspace`, `resolveWorkspacePath`, `resolveSafeWorkspacePath`, `readWorkspaceFile`, `writeWorkspaceFile`, `workspaceFileExists`, `walkWorkspaceEntries` | Prevents `../`, outside absolutes, null bytes, and symlink escapes via `fs.realpath`. |
| `src/tools/` | `ToolRegistry`, `ToolExecutor`, `toOpenAIFunction`, `toAnthropicTool`, `toGeminiFunctionDeclaration`, `applySearchReplacePatch`, `createUnifiedDiff`, `createBuiltinTools`, `createEchoTool` | Registers tools, checks required args, enforces permissions, and turns runtime exceptions into `{ ok: false, error }` results. |
| `src/permissions/` | `PermissionEngine`, `StaticPermissionAuthorizer`, `PermissionPrompt`, `PermissionAuthorizer` | Risk policy (`read` auto-allowed by default, `write`/`execute` ask prompt and optionally cache for the session). |
| `src/agent/` | `AgentRuntime`, `DuplicateCallDetector` | Bounded multi-turn loop (`maxTurns: 20`, `maxToolCallsPerTurn: 8`, `duplicateLimit: 3`). |

---

## 3. Data Flow Inside `AgentRuntime` + `ToolExecutor`

```mermaid
sequenceDiagram
    participant Caller as ChatSession
    participant Runtime as AgentRuntime
    participant Provider as LLMProvider
    participant Detector as DuplicateCallDetector
    participant Executor as ToolExecutor
    participant Tool as read_file / write_file

    Caller->>Runtime: streamTurn({ provider, model, messages, tools })
    Runtime->>Provider: stream(LLMRequest)
    Provider-->>Runtime: tool.call (id="c1", name="read_file", arguments={path:"README.md"})
    Runtime->>Detector: record(call)
    Detector-->>Runtime: false (not a duplicate loop)
    Runtime-->>Caller: tool.started
    Runtime->>Executor: execute(call, context)
    Executor->>Tool: execute({ path: "README.md" }, context)
    Tool-->>Executor: { ok: true, output: "1: # Syntra..." }
    Executor-->>Runtime: ToolResult
    Runtime-->>Caller: tool.completed
    Runtime->>Provider: stream(messages + assistant(toolCalls) + tool(result))
    Provider-->>Runtime: content.delta -> response.completed
    Runtime-->>Caller: response.completed
```

---

## 4. Request & Result Shapes

### Normalized `LLMRequest` Input
```json
{
  "model": "gemini-3.8-flash",
  "messages": [
    { "role": "user", "content": "Read README.md lines 1 to 5" }
  ],
  "tools": [
    {
      "name": "read_file",
      "description": "Read UTF-8 text contents of a file inside the workspace, with optional 1-based line slicing.",
      "parameters": {
        "type": "object",
        "properties": {
          "path": { "type": "string" },
          "startLine": { "type": "integer" },
          "endLine": { "type": "integer" }
        },
        "required": ["path"],
        "additionalProperties": false
      }
    }
  ]
}
```

### Canonical `ToolResult` Output
```json
{
  "ok": true,
  "output": "1: # Syntra (`agent-syntra`)\n2: \n3: > Local-first autonomous agent runtime...",
  "metadata": {
    "path": "README.md",
    "startLine": 1,
    "endLine": 5,
    "totalLines": 180
  }
}
```
