# Feature Guide: Tool Calling & Multi-Turn Agent Loop

This is the core autonomous loop of Syntra. Instead of stopping at a single text reply, `AgentRuntime` lets the model request tools (`read_file`, `apply_patch`, `run_command`, etc.), waits for permission approval when needed, executes the tools inside the workspace, and feeds results back into the model until a final answer is ready.

---

## 1. User Flow Diagram

```mermaid
flowchart TD
    Ask(["User asks: 'Fix the typo in README.md'"]) --> Send["ChatSession sends prompt + ToolDefinitions"]
    Send --> ModelDecides{"Model response"}
    ModelDecides -->|Text only| PrintFinal["Stream final text answer"] --> Done(["Return to prompt"])
    ModelDecides -->|tool.call: read_file| AutoRead["PermissionEngine: read risk -> auto-allow"]
    AutoRead --> ShowGear["Display '⚙ read_file...' -> '✓ read_file'"]
    ShowGear --> FeedBack["Send file contents back to model as role='tool'"]
    FeedBack --> ModelDecides2{"Model next action"}
    ModelDecides2 -->|tool.call: apply_patch| AskPerm["PermissionEngine: write risk -> Prompt user"]
    AskPerm --> UserChoice{"Allow once / Allow session / Deny"}
    UserChoice -->|Allow| ApplyEdit["ToolExecutor edits file + shows '✓ apply_patch'"] --> FeedPatch["Send diff result to model"] --> ModelDecides
    UserChoice -->|Deny| SendDenied["Send 'Permission denied' result to model"] --> ModelDecides
```

---

## 2. Component Architecture

```mermaid
flowchart TD
    Chat["ChatSession\nresolveActiveTools()"] --> Runtime["AgentRuntime\n(maxTurns=20, maxToolCallsPerTurn=8)"]
    Runtime --> Detector["DuplicateCallDetector\n(blocks >3 identical calls)"]
    Runtime --> Provider["LLMProvider Adapter\n(toOpenAIFunction / toAnthropicTool / toGeminiFunctionDeclaration)"]
    Runtime --> Executor["ToolExecutor"]
    Executor --> Registry["ToolRegistry (9 Builtin Tools)"]
    Executor --> Engine["PermissionEngine"]
    Engine --> Prompt["TerminalPermissionPrompt"]
```

Note: `ChatSession.resolveActiveTools()` checks `model.capabilities?.tools`: if a local model explicitly declares `tools: false` (such as Ollama `gemma:2b`), tools are omitted cleanly so the API does not reject the request.

---

## 3. Multi-Turn Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    participant Chat as ChatSession
    participant Runtime as AgentRuntime
    participant Provider as Provider Adapter
    participant Det as DuplicateCallDetector
    participant Exec as ToolExecutor
    participant Perm as PermissionEngine
    participant Prompt as TerminalPermissionPrompt

    Chat->>Runtime: streamTurn({ provider, model, messages, tools })

    Note over Runtime,Provider: Turn 1 — Model inspects file
    Runtime->>Provider: stream(messages=[user], tools=[9 tools])
    Provider-->>Runtime: tool.call { id: "c1", name: "read_file", arguments: { path: "note.txt" } }
    Provider-->>Runtime: response.completed (suppressed by Runtime)
    Runtime->>Det: record(c1) -> false
    Runtime-->>Chat: tool.started("read_file")
    Runtime->>Exec: execute(c1, ctx)
    Exec->>Perm: authorize({ toolName: "read_file", risk: "read" })
    Perm-->>Exec: "allow"
    Exec-->>Runtime: { ok: true, output: "1: helo world" }
    Runtime-->>Chat: tool.completed

    Note over Runtime,Provider: Turn 2 — Model patches file
    Runtime->>Provider: stream(messages=[user, assistant(c1), tool(c1)])
    Provider-->>Runtime: tool.call { id: "c2", name: "apply_patch", arguments: { path: "note.txt", oldText: "helo", newText: "hello" } }
    Runtime->>Det: record(c2) -> false
    Runtime-->>Chat: tool.started("apply_patch")
    Runtime->>Exec: execute(c2, ctx)
    Exec->>Perm: authorize({ toolName: "apply_patch", risk: "write" })
    Perm->>Prompt: prompt(request)
    Prompt-->>Perm: "allow_once"
    Perm-->>Exec: "allow"
    Exec-->>Runtime: { ok: true, output: "--- a/note.txt..." }
    Runtime-->>Chat: tool.completed

    Note over Runtime,Provider: Turn 3 — Final summary
    Runtime->>Provider: stream(messages=[..., assistant(c2), tool(c2)])
    Provider-->>Runtime: content.delta ("Fixed 'helo' -> 'hello' in note.txt.")
    Provider-->>Runtime: response.completed (no toolCalls)
    Runtime-->>Chat: response.completed
```

---

## 4. Detailed Data Flow Trace (Turn 1 → Turn 2 → Turn 3)

### Turn 1 Output From Provider (`response.completed`)
```json
{
  "content": "",
  "model": "gpt-4o",
  "provider": "openai",
  "toolCalls": [
    {
      "id": "call_read_1",
      "name": "read_file",
      "arguments": { "path": "note.txt" }
    }
  ]
}
```

### Turn 2 Input Built by `AgentRuntime`
`AgentRuntime` pushes the assistant tool call message and the `ToolExecutor` result message:
```json
[
  { "role": "user", "content": "Fix the typo in note.txt" },
  {
    "role": "assistant",
    "content": "",
    "toolCalls": [
      { "id": "call_read_1", "name": "read_file", "arguments": { "path": "note.txt" } }
    ]
  },
  {
    "role": "tool",
    "name": "read_file",
    "toolCallId": "call_read_1",
    "content": "1: helo world"
  }
]
```

### Turn 2 If User Denies Permission
If the user selects `Deny`, `ToolExecutor` does **not** throw — it returns a structured result so the model can recover gracefully:
```json
{
  "role": "tool",
  "name": "apply_patch",
  "toolCallId": "call_patch_2",
  "content": "Error: Permission denied for tool 'apply_patch'."
}
```

### Turn 3 Final Persisted Session History
`ChatSession` receives all intermediate + final messages via `onMessage` and appends them once the turn completes:
- `user` → `assistant(toolCalls: [read_file])` → `tool(read_file)` → `assistant(toolCalls: [apply_patch])` → `tool(apply_patch)` → `assistant("Fixed 'helo' -> 'hello' in note.txt.")`.

---

## Source Map
- [agent-runtime.ts](file:///Users/yash/agent-syntra/packages/core/src/agent/agent-runtime.ts)
- [duplicate-detector.ts](file:///Users/yash/agent-syntra/packages/core/src/agent/duplicate-detector.ts)
- [executor.ts](file:///Users/yash/agent-syntra/packages/core/src/tools/executor.ts)
- [permission-engine.ts](file:///Users/yash/agent-syntra/packages/core/src/permissions/permission-engine.ts)
- [permission-authorizer.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/permission-authorizer.ts)
- [schema-converter.ts](file:///Users/yash/agent-syntra/packages/core/src/tools/schema-converter.ts)
