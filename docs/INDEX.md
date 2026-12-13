# Syntra Documentation Index & Learning Hub

Welcome to the Syntra developer documentation. Whether you are exploring an AI agent codebase for the first time or extending Syntra with new providers and tools, this guide maps the entire repository from top to bottom.

---

## Recommended Reading Order for Beginners

```mermaid
flowchart LR
    S1["1. README.md\nQuick Start & Commands"] --> S2["2. architecture.md\nLayers & Clean Architecture"]
    S2 --> S3["3. features/\nUser Flows & JSON Traces"]
    S3 --> S4["4. modules/\nPackage-by-Package Internals"]
    S4 --> S5["5. adr/\nWhy Decisions Were Made"]
```

---

## 1. Core Architecture & Milestones

| Document | Focus |
| :--- | :--- |
| [System Architecture](./architecture.md) | Clean Architecture dependency rules, full Phase 1 + Phase 2 component map, streaming + tool-loop sequence, and end-to-end JSON payload trace |
| [Provider Architecture](./providers.md) | `LLMProvider` contract, OpenAI-compatible shared adapter, Anthropic/Gemini native mapping, retries, and adding a new provider |
| [Tool System](./tool-system.md) | `ToolDefinition`, `ToolRegistry`, `ToolExecutor`, schema converters, and builtin tools catalog |
| [Filesystem & Workspace Boundary](./filesystem-tools.md) | Lexical + `fs.realpath` symlink containment (`resolveSafeWorkspacePath`) and safe file helpers |
| [Agent Runtime](./agent-runtime.md) | Multi-turn loop, `maxTurns`, `maxToolCallsPerTurn`, and `DuplicateCallDetector` |
| [Permission System](./permission-system.md) | Risk tiers (`read`, `write`, `execute`), `PermissionEngine`, and `TerminalPermissionPrompt` |
| [Shell Tool (`run_command`)](./shell-tool.md) | Subprocess spawning, timeouts, 64 KB output caps, `AbortSignal`, and secret redaction |
| [Security Model](./security.md) | Credential encryption, POSIX modes, runtime redaction, and boundary enforcement |
| [Phase 1 Milestone](./phase-1.md) | Foundational CLI, streaming, providers, and credentials scope |
| [Phase 2 Milestone](./phase-2.md) | Local tools, permissions, tool calling, and single-agent runtime scope |

---

## 2. Feature-by-Feature Guides (`docs/features/`)

Each feature guide includes a **User Flow Diagram**, **Component Architecture**, **Sequence Diagram**, and **Request/Response Data Flow JSON Example**:

| Feature Guide | What You Will Learn |
| :--- | :--- |
| [Onboarding & Credentials](./features/onboarding-and-credentials.md) | `syntra init` wizard flow, masked `askSecret` input, API validation, and AES-256-GCM storage |
| [Interactive Chat & Live Streaming](./features/interactive-chat-and-streaming.md) | Raw-mode prompt editor, live word-by-word prose + framed code highlighting, `Ctrl+C` cancellation, and error rollback |
| [Tool Calling & Agent Loop](./features/tool-calling-and-agent-loop.md) | How the LLM asks to run tools, permission approval, tool execution, `role: 'tool'` feedback, and multi-turn JSON traces |
| [Workspace Boundary & Shell Safety](./features/workspace-and-shell-safety.md) | Symlink escape defense, `apply_patch` unified diffs, and guarded `run_command` subprocess execution |
| [CLI Commands & Configuration](./features/cli-commands-and-config.md) | Subcommands (`config`, `providers`, `models`, `chat`), Zod validation, env overrides, and slash commands |

---

## 3. Module Architecture Guides (`docs/modules/`)

Every workspace package explained cleanly for contributors:

| Package | Guide | Primary Responsibilities |
| :--- | :--- | :--- |
| `@syntra/core` | [Core Module Guide](./modules/core.md) | Domain contracts, `LLMStreamEvent`, errors, workspace boundary, tools, permissions, `AgentRuntime` |
| `@syntra/providers` | [Providers Module Guide](./modules/providers.md) | `ProviderRegistry`, retry wrapper, `OpenAI`/`Anthropic`/`Gemini`/`Groq`/`Ollama`/`Mock` adapters |
| `@syntra/config` | [Config Module Guide](./modules/config.md) | `ConfigManager`, `AppConfigSchema`, `EnvCredentialStore`, `EncryptedFileCredentialStore`, `CompositeCredentialStore` |
| `@syntra/shared` | [Shared Module Guide](./modules/shared.md) | `withRetry`, `redactSecret` / `redactString` / `sanitizeMetadata`, `flattenNestedErrorMessage`, `ConsoleLogger` |
| `@syntra/cli` | [CLI Module Guide](./modules/cli.md) | Commander routing, `OnboardingWizard`, `ChatSession`, `SlashCommandHandler`, `TerminalInput`, `TerminalRenderer` |

---

## 4. Architecture Decision Records (`docs/adr/`)

| ADR | Decision |
| :--- | :--- |
| [ADR 001](./adr/001-typescript-node-runtime.md) | TypeScript 5.8+, Node.js 22+, native ESM, pnpm, and tsup |
| [ADR 002](./adr/002-provider-adapter-pattern.md) | Hexagonal Provider Adapter and Registry pattern |
| [ADR 003](./adr/003-async-iterable-streaming.md) | `AsyncIterable<LLMStreamEvent>` event streaming |
| [ADR 004](./adr/004-cli-core-separation.md) | Decoupling terminal presentation from domain logic |
| [ADR 005](./adr/005-configuration-storage.md) | Separation of `config.json` and AES-256-GCM `credentials.json` |
| [ADR 006](./adr/006-tool-registry.md) | Canonical `Tool` contract and `ToolRegistry` |
| [ADR 007](./adr/007-tool-executor.md) | Centralized `ToolExecutor` error and permission boundary |
| [ADR 008](./adr/008-permission-engine.md) | Risk-tiered `PermissionEngine` with session caching |
| [ADR 009](./adr/009-workspace-boundary.md) | Lexical + `fs.realpath` workspace containment |
| [ADR 010](./adr/010-shell-execution.md) | Bounded `run_command` timeouts, output caps, and redaction |
| [ADR 011](./adr/011-agent-runtime.md) | Iterative `AgentRuntime` with duplicate-call detection |
