# Agent Runtime

`AgentRuntime` (`packages/core/src/agent/agent-runtime.ts`) turns single request-response chat into an autonomous, bounded multi-turn loop capable of invoking workspace tools and feeding their outputs back to the LLM.

---

## 1. Execution Loop & Safeguards

```mermaid
flowchart TD
    Start(["streamTurn(input)"]) --> TurnCheck{"turn < maxTurns (20)?"}
    TurnCheck -->|No| StopNotice["Emit stop notice & response.completed"]
    TurnCheck -->|Yes| CallLLM["provider.stream(workingMessages, tools)"]
    CallLLM --> Collect["Forward deltas & usage\nCollect toolCalls"]
    Collect --> HasCalls{"requestedCalls.length > 0\nand tools active?"}
    HasCalls -->|No| Done(["Record assistant reply\nEmit final response.completed"])
    HasCalls -->|Yes| PushAsst["Append assistant(toolCalls) message"]
    PushAsst --> Slice["Cap to maxToolCallsPerTurn (8)"]
    Slice --> DupCheck{"DuplicateCallDetector\nexceeded 3 repeats?"}
    DupCheck -->|Yes| Blocked["Return loop-blocked ToolResult"]
    DupCheck -->|No| RunExec["ToolExecutor.execute(call)"]
    Blocked --> AppendTool
    RunExec --> AppendTool["Emit tool.completed\nAppend role='tool' message"]
    AppendTool --> TurnCheck
```

---

## 2. Key Design Rules

- **Intermediate Completion Suppression**: While tools are still being called, `AgentRuntime` holds back intermediate `response.completed` events so `ChatSession` does not close the UI block prematurely; only the final text response triggers `renderCompletionEnd()`.
- **Key-Order-Independent Loop Detection (`DuplicateCallDetector`)**: Canonicalizes tool arguments with sorted keys (`{ a: 1, b: 2 }` === `{ b: 2, a: 1 }`) and blocks identical calls after `maxOccurrences` (default `3`).
- **Session History Integrity**: `onMessage` callbacks buffer intermediate `assistant` and `tool` turns inside `ChatSession`, committing them only on successful completion so failed or cancelled runs roll back cleanly.

See [Tool Calling & Agent Loop](./features/tool-calling-and-agent-loop.md) for full JSON message sequences.
