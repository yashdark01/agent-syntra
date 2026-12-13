# Shell Tool (`run_command`)

`createRunCommandTool()` (`packages/core/src/tools/builtin/run-command.ts`) lets the agent run builds, tests, git diagnostics, and scripts inside the workspace under strict runtime boundaries.

---

## 1. Execution & Safety Lifecycle

```mermaid
sequenceDiagram
    participant Exec as ToolExecutor
    participant Perm as PermissionEngine
    participant Cmd as run_command
    participant Child as Child Process

    Exec->>Perm: authorize({ toolName: "run_command", risk: "execute", input })
    Perm-->>Exec: "allow" (after user approval)
    Exec->>Cmd: execute({ command, cwd, timeoutMs }, context)
    Cmd->>Cmd: resolveSafeWorkspacePath(workspace, cwd ?? ".")
    Cmd->>Child: spawn(command, { cwd, shell: true })

    par Output Capture
        Child-->>Cmd: stdout / stderr (capped at 64 KB)
    and Guardrails
        Note over Cmd: Timer (30s default, 120s max) & AbortSignal listener
    end

    Child-->>Cmd: close(code)
    Cmd->>Cmd: redactString(combinedOutput)
    Cmd-->>Exec: { ok: code === 0, output, error?, metadata }
```

---

## 2. Guardrails

| Guard | Value | Behavior |
| :--- | :--- | :--- |
| Risk level | `'execute'` | Always prompts via `PermissionEngine` unless pre-approved for the session |
| Working directory | `resolveSafeWorkspacePath` | Rejects escapes (`../`, outside absolutes, symlinks) via `WorkspaceBoundaryError` |
| Timeout | `30,000 ms` default (`120,000 ms` max) | Sends `SIGTERM` and returns `{ ok: false, error: "Command timed out..." }` |
| Cancellation | `context.signal` | Sends `SIGTERM` immediately on `Ctrl+C` abort |
| Output limit | `64 KB` combined stdout + stderr | Truncates cleanly with `[output truncated at 64KB]` |
| Secret scrubbing | `redactString()` | Masks matched API keys and `Bearer` tokens before returning to LLM or terminal |
