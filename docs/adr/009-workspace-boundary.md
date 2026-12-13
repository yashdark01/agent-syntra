# ADR 009: Workspace Boundary

## Status
Accepted

## Context
Filesystem and shell tools must not read or write outside the project the user launched Syntra in. Phase 1 displayed a workspace path in the banner but did not enforce it.

## Decision
1. `@syntra/core` owns `Workspace`, `resolveWorkspacePath`, `resolveSafeWorkspacePath`, and workspace filesystem helpers.
2. Every user-supplied path is resolved against `workspace.root` (typically `process.cwd()`).
3. Paths that normalize outside the root — or follow symlinks outside the real root via `fs.realpath` — throw `WorkspaceBoundaryError` (`..`, absolute escapes, null bytes, symlink escapes).
4. Builtin tools call `resolveSafeWorkspacePath` (or the filesystem helpers) before I/O or subprocess spawning.

## Consequences
- Core now includes a Node filesystem boundary, which is a Phase 2 exception to the Phase 1 “no filesystem in core” rule.
- CLI remains responsible for choosing the root; tools remain responsible for never bypassing the helper.
