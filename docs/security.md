# Security Model

Syntra is engineered around **local-first security**: user secrets, unapproved file writes, and arbitrary shell commands are isolated, guarded, and scrubbed across all runtime boundaries.

---

## 1. Security Layers Overview

```mermaid
flowchart TD
    Creds["1. Credential Isolation\nEnv vars > AES-256-GCM ~/.syntra/credentials.json (0600)"] --> Redact["2. Runtime Secret Redaction\nredactString / sanitizeMetadata"]
    WS["3. Symlink-Safe Workspace Boundary\nresolveSafeWorkspacePath (fs.realpath)"] --> Perms["4. Risk-Based Permission Engine\nread=allow, write/execute=interactive approval"]
    Perms --> Shell["5. Bounded Shell Execution\n30s-120s timeout, 64KB output cap, SIGTERM abort"]
```

---

## 2. Threat Mitigations

| Area | Mechanism | Implementation |
| :--- | :--- | :--- |
| Secret storage | Encrypted credentials separated from `config.json` | [credentials.ts](file:///Users/yash/agent-syntra/packages/config/src/credentials.ts) (`AES-256-GCM`, `scryptSync` key, `0600` POSIX file mode) |
| Secret leakage | Regex + recursive key-based scrubbing (`sk-`, `sk-ant-`, `AIzaSy`, `gsk_`, `Bearer `) | [redact.ts](file:///Users/yash/agent-syntra/packages/shared/src/security/redact.ts) |
| Directory traversal | Lexical + `fs.realpath` ancestor containment checks | [boundary.ts](file:///Users/yash/agent-syntra/packages/core/src/workspace/boundary.ts) |
| Unattended file/shell writes | `PermissionEngine` defaults to `'deny'` when headless without a prompt | [permission-engine.ts](file:///Users/yash/agent-syntra/packages/core/src/permissions/permission-engine.ts) |
| Runaway agent loops | `maxTurns` (`20`), `maxToolCallsPerTurn` (`8`), and `DuplicateCallDetector` (`3`) | [agent-runtime.ts](file:///Users/yash/agent-syntra/packages/core/src/agent/agent-runtime.ts) |
