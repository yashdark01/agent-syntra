# Module Guide: `@syntra/cli` (`apps/cli`)

`@syntra/cli` is Syntra's presentation and orchestration layer. It parses CLI commands, runs the onboarding wizard, drives the interactive REPL (`ChatSession`), renders live markdown and syntax-highlighted code frames, and prompts for write/execute permissions.

---

## 1. Internal Module Architecture

```mermaid
flowchart TD
    Entry["src/index.ts\nCommander Program + Registry Setup"] --> Init["commands/init.ts\nsyntra init"]
    Entry --> ChatCmd["commands/chat.ts\nsyntra / syntra chat"]
    Entry --> ConfigCmd["commands/config.ts\nlist, get, set, reset"]
    Entry --> ProvCmd["commands/providers.ts\nlist, remove"]
    Entry --> ModCmd["commands/models.ts\nsyntra models"]

    Init --> Wizard["onboarding/onboarding-wizard.ts\nOnboardingWizard"]
    ChatCmd --> Session["chat/chat-session.ts\nChatSession"]
    Session --> Slash["chat/slash-commands.ts\nSlashCommandHandler"]
    Session --> PermPrompt["ui/permission-authorizer.ts\nTerminalPermissionPrompt"]
    Session --> Input["ui/terminal-input.ts\nTerminalInput"]
    Session --> Renderer["ui/terminal-renderer.ts\nTerminalRenderer"]

    Renderer --> MD["ui/markdown-formatter.ts\nStreamingMarkdownFormatter"]
    MD --> Highlight["ui/code-highlighter.ts\nhighlightCodeLine"]
    MD & Renderer --> Box["ui/box-frame.ts\nrenderBoxHeader / Line / Footer"]
    Session --> Spin["ui/spinner.ts\nSpinner"]
```

---

## 2. Key Components Explained

| Component | File | Responsibilities |
| :--- | :--- | :--- |
| CLI Router | `src/index.ts` | Loads `.env`, instantiates `ConfigManager`, `CompositeCredentialStore`, `ProviderRegistry` (all 6 providers), `TerminalRenderer`, and `TerminalInput`; toggles `--debug`. |
| Onboarding Wizard | `src/onboarding/onboarding-wizard.ts` | Multi-select provider checkboxes, masked `askSecret()` API entry, live credential checks, default provider & model selection. |
| Chat REPL | `src/chat/chat-session.ts` | Migrates retired Gemini models, wires `ToolRegistry` + `AgentRuntime`, handles `streaming` vs `generate`, tracks `TokenUsage`, cancels via `AbortController`, and rolls back failed/cancelled turns. |
| Slash Commands | `src/chat/slash-commands.ts` | Handles `/help`, `/clear`, `/provider`, `/model`, `/config`, `/status`, `/exit` (plus `/` interactive picker). |
| Terminal Input | `src/ui/terminal-input.ts` | Raw-mode line editor supporting `left`/`right`/`home`/`end`/`Ctrl+A`/`Ctrl+E`, history (`up`/`down`), multi-line wrap/paste painting, `Tab` completion cycling, radio/checkbox menus, non-TTY fallbacks, and clean `close()` stdin pause/raw reset. |
| Streaming Renderer | `src/ui/terminal-renderer.ts` + `markdown-formatter.ts` + `code-highlighter.ts` + `box-frame.ts` | Streams prose tokens immediately (`liveStreamProse`), frames fenced code blocks with `highlightCodeLine` (live TTY line redraws via `\r\x1b[2K`), and enforces right box alignment (`overflow: 'wrap' \| 'truncate'`). |
| Permission Prompt | `src/ui/permission-authorizer.ts` | Implements `PermissionPrompt` for `PermissionEngine` (`Allow once`, `Allow for this session`, `Deny`). |

---

## 3. Live Streaming Renderer Pipeline (`StreamingMarkdownFormatter`)

```mermaid
flowchart LR
    Delta["Incoming delta chunk"] --> CheckFence{"Inside fenced code block?"}
    CheckFence -->|No: Prose| Prefix{"Line-start block prefix?\n(fence, #, >, -, 1.)"}
    Prefix -->|No| Immediate["Emit prose immediately\n(0ms word-by-word)"]
    Prefix -->|Yes| LineFmt["Format heading/quote/list\non newline"]
    CheckFence -->|Yes: Code| TTY{"TTY stdout?"}
    TTY -->|Yes| LiveCode["highlightCodeLine + renderBoxLine\nRedraw active line via \\r\\x1b[2K"]
    TTY -->|No| BufferCode["Emit highlighted box line on \\n"]
```
