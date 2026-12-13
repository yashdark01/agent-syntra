# Syntra (`agent-syntra`)

> Local-first autonomous agent runtime and CLI platform for your terminal.

Syntra connects your terminal to **OpenAI**, **Anthropic**, **Google Gemini**, **Groq**, and **local Ollama** through a clean, provider-agnostic architecture — complete with live word-by-word token streaming, syntax-highlighted code frames, encrypted local credential storage, workspace-contained file & shell tools, risk-based interactive permissions, and a multi-turn `AgentRuntime`.

---

## Documentation Hub (Start Here)

New to the codebase? Follow the guided reading path in **[docs/INDEX.md](./docs/INDEX.md)**:

- **Big Picture**: [Architecture Overview](./docs/architecture.md) · [Phase 1 Milestone](./docs/phase-1.md) · [Phase 2 Milestone](./docs/phase-2.md)
- **Feature Guides (User Flow + Sequence + JSON Data Flow)**:
  - [Onboarding & Encrypted Credentials](./docs/features/onboarding-and-credentials.md)
  - [Interactive Chat & Live Streaming](./docs/features/interactive-chat-and-streaming.md)
  - [Tool Calling & Agent Loop](./docs/features/tool-calling-and-agent-loop.md)
  - [Workspace Boundary & Shell Safety](./docs/features/workspace-and-shell-safety.md)
  - [CLI Commands & Configuration](./docs/features/cli-commands-and-config.md)
- **Module Architecture Guides (Package Deep-Dives)**:
  - [`@syntra/core` — Domain, Tools, Permissions & Runtime](./docs/modules/core.md)
  - [`@syntra/providers` — Adapter Layer, Registry & Retries](./docs/modules/providers.md)
  - [`@syntra/config` — Zod Config & AES-256-GCM Credentials](./docs/modules/config.md)
  - [`@syntra/shared` — Retry, Secret Redaction & Logging](./docs/modules/shared.md)
  - [`@syntra/cli` — Commands, REPL, Input Editor & Renderer](./docs/modules/cli.md)
- **Design Decisions**: [Architecture Decision Records (`docs/adr/`)](./docs/adr/001-typescript-node-runtime.md)

---

## High-Level Architecture

```mermaid
flowchart TD
    User["Developer Terminal"] --> CLI["@syntra/cli (Commander + ChatSession)"]
    CLI --> Input["TerminalInput (Raw Editor + Tab Cycling)"]
    CLI --> Renderer["TerminalRenderer (StreamingMarkdown + BoxFrame)"]
    CLI --> Prompt["TerminalPermissionPrompt"]

    CLI --> Runtime["AgentRuntime (@syntra/core)"]
    Runtime --> LoopGuard["DuplicateCallDetector"]
    Runtime --> Executor["ToolExecutor"]
    Executor --> Perm["PermissionEngine"]
    Perm --> Prompt
    Executor --> Tools["9 Builtin Workspace & Shell Tools"]
    Tools --> Boundary["resolveSafeWorkspacePath (fs.realpath)"]

    Runtime --> Registry["ProviderRegistry (@syntra/providers)"]
    Registry --> Retry["executeWithProviderRetry (@syntra/shared)"]
    Retry --> Vendors["OpenAI / Anthropic / Gemini / Groq / Ollama / Mock"]

    CLI --> Config["ConfigManager & CompositeCredentialStore (@syntra/config)"]
```

---

## Key Features (Phase 1 + Phase 2)

- **Provider-Agnostic Streaming**: Canonical `LLMProvider` contract yielding typed `AsyncIterable<LLMStreamEvent>` events (`response.started`, `content.delta`, `tool.call`, `tool.started`, `tool.completed`, `usage`, `response.completed`, `response.error`).
- **6 Built-in Adapters**: First-class support for **OpenAI**, **Anthropic**, **Google Gemini**, **Groq**, **Ollama (Local)**, and **MockLLMProvider**, with automatic exponential backoff retries (`withRetry`) on transient `429` / `5xx` errors.
- **Live Terminal Experience**: Word-by-word prose streaming, fenced code blocks inside rounded box frames with syntax highlighting, arrow-key menus, cursor editing, history recall, and `Tab` completion cycling.
- **9 Workspace & Shell Tools**: `read_file`, `write_file`, `apply_patch`, `file_exists`, `get_file_info`, `list_directory`, `search_files`, `search_text`, and `run_command`.
- **Security by Design**:
  - Symlink-safe workspace boundary (`resolveSafeWorkspacePath` via `fs.realpath`).
  - Risk-based `PermissionEngine` (`read` auto-allowed, `write` and `execute` require approval).
  - AES-256-GCM local credential storage (`~/.syntra/credentials.json`, mode `0600`) separate from `config.json`.
  - Runtime secret redaction across logs, errors, and shell outputs (`@syntra/shared`).

---

## Prerequisites & Installation

- **Node.js**: `22.0.0` or higher
- **pnpm**: `9.0.0` or higher (`pnpm 11+` recommended)

```bash
# 1. Install dependencies across all workspace packages
pnpm install

# 2. Build all packages and CLI bundle
pnpm build

# 3. Optional: copy environment template if using .env overrides
cp .env.example .env
```

---

## Quick Start

### First-Run Setup (`syntra init`)

```bash
pnpm syntra init
```

The interactive wizard configures one or more providers (`Ollama (Local)`, `Groq`, `Gemini`, `OpenAI`, `Anthropic`), validates credentials (`models.list` or Ollama `/api/tags`), and saves your default provider and model to `~/.syntra/config.json`.

### Interactive Agent Chat (`syntra`)

```bash
pnpm syntra
```

You can also override provider/model per session or run non-interactively:

```bash
pnpm syntra chat --provider groq --model llama-3.3-70b-versatile
```

---

## CLI & Slash Commands

### CLI Subcommands

| Command | Description |
| :--- | :--- |
| `syntra` | Launch interactive chat (auto-runs `init` if unconfigured) |
| `syntra init` | Run the interactive provider & credential setup wizard |
| `syntra chat [-p provider] [-m model]` | Start chat with optional provider/model overrides |
| `syntra config [list]` | Show current config dir, file path, and active settings |
| `syntra config get <key>` | Print a single configuration key |
| `syntra config set <key> <value>` | Validate and update a configuration setting |
| `syntra config reset` | Reset `~/.syntra/config.json` to `DEFAULT_CONFIG` |
| `syntra providers [list]` | Show registered providers, credential status, and models |
| `syntra providers remove <provider>` | Remove stored local credentials for a provider |
| `syntra models [-p provider]` | List models, context windows, and capabilities |
| `syntra --debug` | Enable verbose debug logging and redacted stack traces |

### Interactive Slash Commands

| Command | Action |
| :--- | :--- |
| `/help` | Show slash command reference box |
| `/clear` | Clear in-memory conversation history |
| `/provider [id]` | Switch active LLM provider interactively or by ID |
| `/model [id]` | Switch active model interactively or by ID |
| `/config` | Print active configuration values |
| `/status` | Display provider, model, workspace, messages, and token usage |
| `/exit` (or `/quit`) | Close terminal input cleanly and leave the session |

---

## Builtin Workspace & Shell Tools

| Tool | Risk | Purpose |
| :--- | :--- | :--- |
| `read_file` | `read` | Read UTF-8 file contents with optional `startLine` / `endLine` |
| `file_exists` | `read` | Check whether a path exists inside the workspace |
| `get_file_info` | `read` | Inspect file/directory type, byte size, and mtime |
| `list_directory` | `read` | List directory entries (flat or recursive, skipping `.git`/`node_modules`) |
| `search_files` | `read` | Find files by substring or glob pattern |
| `search_text` | `read` | Search file lines by substring or regular expression |
| `write_file` | `write` | Create or overwrite files (auto-creates missing parent directories) |
| `apply_patch` | `write` | Apply exact search-and-replace edits and emit a unified diff |
| `run_command` | `execute` | Execute a workspace-scoped shell command (`30s` default timeout, `64 KB` cap) |

---

## Environment Variables

| Variable | Description |
| :--- | :--- |
| `OPENAI_API_KEY` | OpenAI API key |
| `ANTHROPIC_API_KEY` | Anthropic Claude API key |
| `GEMINI_API_KEY` | Google Gemini API key |
| `GROQ_API_KEY` | Groq API key |
| `OLLAMA_BASE_URL` | Custom Ollama URL (takes precedence over `OLLAMA_HOST`) |
| `OLLAMA_HOST` | Standard Ollama daemon host/URL (default `http://127.0.0.1:11434`) |
| `SYNTRA_DEFAULT_PROVIDER` | Override configured default provider |
| `SYNTRA_DEFAULT_MODEL` | Override configured default model |
| `SYNTRA_CONFIG_DIR` | Custom directory for `config.json` and `credentials.json` (default `~/.syntra`) |
| `SYNTRA_DEBUG` | Set `true` or `1` to enable debug logs and `MockLLMProvider` in menus |

---

## Monorepo Structure

```text
agent-syntra/
├── apps/
│   └── cli/                  # CLI entrypoint, REPL, terminal UI & permission prompt (@syntra/cli)
├── packages/
│   ├── shared/               # Retry backoff, secret redaction, error flattener & logger (@syntra/shared)
│   ├── core/                 # Domain types, workspace boundary, tools, permissions & AgentRuntime (@syntra/core)
│   ├── config/               # Zod AppConfig schema & encrypted CredentialStore (@syntra/config)
│   └── providers/            # ProviderRegistry & 6 LLMProvider adapters (@syntra/providers)
├── docs/
│   ├── INDEX.md              # Beginner learning roadmap & documentation map
│   ├── architecture.md       # System architecture, layers & end-to-end data flow
│   ├── features/             # Feature-by-feature user flows, sequences & JSON traces
│   ├── modules/              # Package-by-package module deep-dives
│   └── adr/                  # Architecture Decision Records (001–011)
└── tests/                    # 19 Vitest suites (87 offline deterministic tests)
```

---

## Development & Quality Gates

```bash
pnpm build       # Compile ESM bundles and .d.ts declarations across all 5 packages
pnpm typecheck   # Strict TypeScript check (`tsc --noEmit`) across all packages
pnpm lint        # ESLint check across source and test files
pnpm test        # Run all 19 Vitest suites (87 tests) offline
```

---

## Roadmap

- [x] **Phase 1: Foundation** — CLI, TypeScript ESM monorepo, 6 LLM provider adapters, live streaming, encrypted credentials
- [x] **Phase 2: Local Tools & Agent Runtime** — Symlink-safe workspace boundary, 9 builtin tools, tool calling across all adapters, `PermissionEngine`, `DuplicateCallDetector`, and `AgentRuntime`
- [ ] **Phase 3: Autonomous Planner** — Goal decomposition, task DAG execution, verification checkpoints
- [ ] **Phase 4: Code Intelligence & Indexing** — AST parsing, repository retrieval, context compaction
- [ ] **Phase 5: Multi-Agent Orchestration & Memory** — Sub-agents, MCP integration, persistent session memory

---

## License

Apache-2.0
