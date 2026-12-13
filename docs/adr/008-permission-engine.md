# ADR 008: Permission Engine

## Status
Accepted

## Context
Phase 2 tools span read-only inspection (`read`), file mutations (`write`), and arbitrary shell commands (`execute`). Unattended writes or command execution pose unacceptable risk without user consent.

## Decision
1. `ToolExecutor` invokes `PermissionAuthorizer.authorize()` before every `tool.execute()` call.
2. `PermissionEngine` auto-permits `read` tools by default, caches `allow_session` tool approvals in memory, and prompts via `PermissionPrompt` for `write`/`execute` actions.
3. Missing prompts fail safe to `'deny'`.

## Consequences
- CLI presentation stays decoupled from core tool logic via `TerminalPermissionPrompt`.
- Deterministic offline tests can swap in `StaticPermissionAuthorizer` or mock prompts.
