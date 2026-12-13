# ADR 007: Tool Executor

## Status
Accepted

## Context
The model emits `ToolCall`s; something must look up the tool, check arguments, optionally ask for permission, and return a `ToolResult` without crashing the agent loop.

## Decision
1. `ToolExecutor` is the only runtime entrypoint for executing a call.
2. Unknown tools, missing required arguments, and thrown errors become `{ ok: false, error }` results rather than exceptions.
3. An optional `PermissionAuthorizer` can deny execution before `tool.execute` runs.
4. Adapters never call `execute`; only `AgentRuntime` does.

## Consequences
- Tests can cover executor policy with `createEchoTool()` and a fake authorizer, with no network or disk.
