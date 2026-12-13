# Permission System

Every tool invocation in Syntra passes through `PermissionAuthorizer` inside `ToolExecutor.execute()` before touching the filesystem or spawning a shell process.

---

## 1. Decision Flow

```mermaid
flowchart TD
    Req["ToolExecutor requests authorization\n{ toolName, risk, input }"] --> ReadCheck{"autoAllowRead === true\nand risk === 'read'?"}
    ReadCheck -->|Yes| Allow(["Return 'allow'"])
    ReadCheck -->|No| SessionCheck{"toolName in\nsessionAllowed Set?"}
    SessionCheck -->|Yes| Allow
    SessionCheck -->|No| PromptCheck{"PermissionPrompt\nconfigured?"}
    PromptCheck -->|"No - headless"| Deny(["Fail-safe: Return 'deny'"])
    PromptCheck -->|"Yes"| AskUser["TerminalPermissionPrompt\nDisplay risk badge & path/command"]
    AskUser --> Choice{"User selects"}
    Choice -->|Allow once| Allow
    Choice -->|Allow for this session| Cache["Add toolName to sessionAllowed"] --> Allow
    Choice -->|Deny or Esc/Ctrl+C| Deny
```

---

## 2. Components

| Symbol | Location | Role |
| :--- | :--- | :--- |
| `PermissionAuthorizer` | `packages/core/src/permissions/types.ts` | Canonical interface `authorize(request) -> 'allow' \| 'deny'` |
| `PermissionEngine` | `packages/core/src/permissions/permission-engine.ts` | Policy engine handling `autoAllowRead`, `allow_session` caching, and fail-safe denial |
| `StaticPermissionAuthorizer` | `packages/core/src/permissions/authorizer.ts` | Deterministic `'allow'` or `'deny'` authorizer for offline tests |
| `TerminalPermissionPrompt` | `apps/cli/src/ui/permission-authorizer.ts` | Interactive terminal prompt built on `TerminalInput.select` |
