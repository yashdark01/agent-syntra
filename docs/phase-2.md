# Syntra Phase 2: Local Tools & Agent Runtime

Phase 2 delivers autonomous local coding and command-execution capabilities on top of the Phase 1 foundation.

---

## Completed Scope

```mermaid
flowchart LR
    P1["Phase 1\nCLI + Providers + Streaming + Credentials"] --> WS["Workspace Boundary\nresolveSafeWorkspacePath"]
    WS --> Tools["9 Builtin Tools + Diff Engine"]
    P1 --> ToolSchemas["Tool Schemas & Adapter Tool Calling\n(all 6 providers)"]
    Tools --> Exec["ToolExecutor + PermissionEngine"]
    ToolSchemas --> Agent["AgentRuntime + DuplicateCallDetector"]
    Exec --> Agent
    Agent --> REPL["ChatSession & TerminalPermissionPrompt"]
```

1. **Workspace & Diff Engine**: `resolveSafeWorkspacePath` (`fs.realpath` symlink containment), `walkWorkspaceEntries`, `applySearchReplacePatch`, and `createUnifiedDiff`.
2. **9 Builtin Tools**: `read_file`, `write_file`, `apply_patch`, `file_exists`, `get_file_info`, `list_directory`, `search_files`, `search_text`, and `run_command`.
3. **Provider Tool Calling & Retries**: All 6 adapters accept `request.tools`, serialize `assistant.toolCalls` and `role: 'tool'` messages, stream `tool.call` events, and retry transient `429`/`5xx` errors via `executeWithProviderRetry`.
4. **Permissions & Runtime Loop**: `PermissionEngine` + `TerminalPermissionPrompt`, `DuplicateCallDetector`, and `AgentRuntime.streamTurn()` integrated cleanly into `ChatSession` and `runChatSession()`.
5. **Quality Gates**: `87` automated tests across `19` Vitest suites, strict TypeScript typechecking, ESM builds, and zero ESLint errors.
