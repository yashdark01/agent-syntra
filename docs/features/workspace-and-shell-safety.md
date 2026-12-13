# Feature Guide: Workspace Boundary & Shell Safety

When an autonomous agent reads, writes, patches, or runs commands locally, security depends on guaranteeing two invariants:
1. No file or directory outside the active `Workspace` root can ever be accessed (even through symlinks).
2. Shell commands cannot hang forever, write outside the project, or leak API tokens.

---

## 1. User & Safety Flow Diagram

```mermaid
flowchart TD
    Call(["Tool called with path or command"]) --> PathCheck["resolveSafeWorkspacePath(workspace, targetPath)"]
    PathCheck --> NullOrDot{"Contains null byte,\n'..' escape, or outside absolute?"}
    NullOrDot -->|Yes| Reject["Throw WorkspaceBoundaryError -> { ok: false, error }"]
    NullOrDot -->|No| SymCheck["Walk up to nearest existing ancestor\nCompare fs.realpath(ancestor) against fs.realpath(root)"]
    SymCheck -->|Escapes real root| Reject
    SymCheck -->|Inxside real root| Kind{"Which operation?"}

    Kind -->|read / list / search| ReadFS["Read/walk UTF-8 files\nSkip .git, node_modules, dist, binaries"]
    Kind -->|write_file / apply_patch| WriteFS["mkdir -p parent dirs\nExact search-replace or write\nReturn unified diff"]
    Kind -->|run_command| Spawn["spawn(command, { cwd: resolvedCwd, shell: true })\n30s timeout · 64KB cap · redactString()"]
```

---

## 2. Component Architecture

```mermaid
flowchart LR
    Tools["9 Builtin Tools\npackages/core/src/tools/builtin/"] --> Boundary["boundary.ts\nresolveWorkspacePath + resolveSafeWorkspacePath"]
    Tools --> FS["filesystem.ts\nreadWorkspaceFile, writeWorkspaceFile, walkWorkspaceEntries"]
    Tools --> Diff["diff.ts\napplySearchReplacePatch, createUnifiedDiff"]
    Tools --> Redact["@syntra/shared\nredactString()"]
    FS --> Boundary
```

---

## 3. Sequence Diagram (`apply_patch` vs Symlink Escape)

```mermaid
sequenceDiagram
    participant Exec as ToolExecutor
    participant Patch as apply_patch
    participant Bound as boundary.ts
    participant Diff as diff.ts
    participant Disk as Node fs/promises

    Note over Exec,Disk: Case A: Valid workspace patch
    Exec->>Patch: execute({ path: "src/app.ts", oldText: "a = 1", newText: "a = 2" })
    Patch->>Bound: resolveSafeWorkspacePath(ws, "src/app.ts")
    Bound->>Disk: fs.realpath(root) & fs.realpath(target)
    Disk-->>Bound: Both inside workspace root
    Patch->>Disk: readFile -> "const a = 1"
    Patch->>Diff: applySearchReplacePatch(...) -> ok is true
    Patch->>Disk: writeFile -> "const a = 2"
    Patch->>Diff: createUnifiedDiff(...)
    Patch-->>Exec: { ok: true, output: "--- a/src/app.ts\n+++ b/src/app.ts..." }

    Note over Exec,Disk: Case B: Symlink escape attempt (escape/secret.txt -> /etc/passwd)
    Exec->>Patch: execute({ path: "escape/secret.txt", ... })
    Patch->>Bound: resolveSafeWorkspacePath(ws, "escape/secret.txt")
    Bound->>Disk: fs.realpath(".../escape") -> "/etc"
    Bound-->>Exec: WorkspaceBoundaryError -> { ok: false, error: "Path is outside the workspace: escape/secret.txt" }
```

---

## 4. Concrete Tool Input & Output Examples

### Example 1: `apply_patch` Request & Unified Diff Result
Request:
```json
{
  "id": "call_patch_1",
  "name": "apply_patch",
  "arguments": {
    "path": "src/app.ts",
    "oldText": "const b = 2;",
    "newText": "const b = 99;"
  }
}
```
Response:
```json
{
  "ok": true,
  "output": "--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,3 +1,3 @@\n const a = 1;\n-const b = 2;\n+const b = 99;\n ",
  "metadata": {
    "path": "src/app.ts",
    "appliedCount": 1,
    "diff": "--- a/src/app.ts\n+++ b/src/app.ts\n@@ -1,3 +1,3 @@\n const a = 1;\n-const b = 2;\n+const b = 99;\n "
  }
}
```

### Example 2: `run_command` Request & Redacted Output
Request:
```json
{
  "id": "call_cmd_1",
  "name": "run_command",
  "arguments": {
    "command": "echo token=sk-proj-1234567890abcdefghijklmnop && pnpm --version",
    "timeoutMs": 15000
  }
}
```
Response:
```json
{
  "ok": true,
  "output": "token=sk-p••••••••mnop\n11.20.0",
  "metadata": { "exitCode": 0, "cwd": "" }
}
```

---

## Source Map
- [boundary.ts](file:///Users/yash/agent-syntra/packages/core/src/workspace/boundary.ts)
- [filesystem.ts](file:///Users/yash/agent-syntra/packages/core/src/workspace/filesystem.ts)
- [diff.ts](file:///Users/yash/agent-syntra/packages/core/src/tools/diff.ts)
- [run-command.ts](file:///Users/yash/agent-syntra/packages/core/src/tools/builtin/run-command.ts)
- [apply-patch.ts](file:///Users/yash/agent-syntra/packages/core/src/tools/builtin/apply-patch.ts)
