# Filesystem Tools & Workspace Boundary

Every filesystem and shell tool in Syntra is strictly confined to the active `Workspace` root (`process.cwd()` when launching `syntra`).

---

## 1. Two-Layer Boundary Verification (`packages/core/src/workspace/boundary.ts`)

A naive `path.resolve(root, input)` check can still be defeated by a symlink inside the repository that points outside (for example, `ln -s /etc ./escape`). Syntra guards against both lexical and symlink escapes:

```mermaid
flowchart TD
    In["User/Model supplies inputPath"] --> Lexical["resolveWorkspacePath(workspace, inputPath)\nRejects empty, null bytes, '..', and outside absolutes"]
    Lexical -->|Outside root| Err["Throw WorkspaceBoundaryError"]
    Lexical -->|Inside root lexically| Real["resolveSafeWorkspacePath(workspace, inputPath)"]
    Real --> WalkUp["Walk up to nearest existing ancestor\nCall fs.realpath() on root and ancestor"]
    WalkUp --> CheckReal{"Real target still\ninside real root?"}
    CheckReal -->|"No - symlink escape"| Err
    CheckReal -->|"Yes"| Safe["Safe to read / mkdir / write / stat / spawn"]
```

---

## 2. Exported Workspace Helpers (`packages/core/src/workspace/filesystem.ts`)

| Function | Description |
| :--- | :--- |
| `createWorkspace(root)` | Normalizes workspace root path |
| `resolveWorkspacePath(ws, path)` | Synchronous lexical containment check |
| `resolveSafeWorkspacePath(ws, path)` | Async lexical + `fs.realpath` symlink containment check |
| `readWorkspaceFile(ws, path)` | Reads UTF-8 contents through `resolveSafeWorkspacePath` |
| `writeWorkspaceFile(ws, path, data)` | Verifies realpath ancestor, runs `fs.mkdir(..., { recursive: true })`, writes UTF-8 file |
| `workspaceFileExists(ws, path)` | Checks accessibility safely inside workspace |
| `walkWorkspaceEntries(ws, start, opts)` | Sorted directory walker skipping `.git`, `node_modules`, `dist`, `.turbo`, `.next` |

---

## 3. Patch & Unified Diff Engine (`packages/core/src/tools/diff.ts`)

- `applySearchReplacePatch(original, edits)`: Applies `{ oldText, newText }` edits sequentially and fails atomically if `oldText` is missing or matches more than one location.
- `createUnifiedDiff(filePath, before, after)`: Computes minimal context-trimmed unified diff hunks (`--- a/...`, `+++ b/...`, `@@ ... @@`) returned in `apply_patch` and `write_file` metadata.
