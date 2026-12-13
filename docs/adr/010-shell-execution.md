# ADR 010: Shell Execution Guardrails

## Status
Accepted

## Context
Autonomous coding agents need shell execution to run builds, tests, and diagnostics, but unconstrained commands can hang indefinitely or leak environment secrets in output.

## Decision
1. `run_command` requires `risk: 'execute'` authorization.
2. `cwd` is verified through `resolveSafeWorkspacePath` inside the workspace root.
3. Execution enforces a bounded timeout (`30s` default, `120s` max), listens to `AbortSignal`, caps output at `64 KB`, and passes output through `redactString`.

## Consequences
- Long-running interactive daemons cannot hang the agent loop.
- Secrets accidentally echoed to stdout/stderr are redacted before reaching model context or terminal logs.
