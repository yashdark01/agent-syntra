# Feature Guide: Interactive Chat & Live Streaming

This guide traces what happens from the moment you type a prompt in the terminal (`❯ `) until live words, syntax-highlighted code blocks, or a `Ctrl+C` cancellation appear on screen.

---

## 1. User Flow Diagram

```mermaid
flowchart TD
    Prompt["Prompt shown: ❯ "] --> Edit["Edit text with Left/Right/Home/End\nHistory with Up/Down · Autocomplete with Tab"]
    Edit --> Submit["Press Enter"]
    Submit --> Empty{"Empty?"}
    Empty -->|Yes| Prompt
    Empty -->|No| Slash{"Starts with / ?"}
    Slash -->|Yes| HandleSlash["Run SlashCommandHandler"]
    HandleSlash --> ExitCheck{"/exit or /quit?"}
    ExitCheck -->|Yes| Teardown["TerminalInput.close() -> exit 0"]
    ExitCheck -->|No| Prompt

    Slash -->|No| Spin["Start Thinking Spinner"]
    Spin --> FirstEvent["response.started arrives\nStop spinner -> print '◆ Syntra'"]
    FirstEvent --> Stream["Stream content.delta chunks"]
    Stream --> Interrupt{"Ctrl+C pressed?"}
    Interrupt -->|Yes| Cancel["AbortSignal -> dropUnansweredUserTurn()\nPrint '✗ Generation cancelled.'"] --> Prompt
    Interrupt -->|No| ErrorCheck{"Provider error?"}
    ErrorCheck -->|Yes| Rollback["dropUnansweredUserTurn()\nPrint redacted error"] --> Prompt
    ErrorCheck -->|No| Complete["response.completed -> flush formatter\nSave assistant message"] --> Prompt
```

---

## 2. Component Architecture (Input → Stream → Formatter)

```mermaid
flowchart LR
    Stdin["process.stdin (Raw TTY / Non-TTY)"] --> Input["TerminalInput\nrunChatEditor / ask"]
    Input --> Session["ChatSession\nhandleUserPrompt / streamResponse"]
    Session -->|Ctrl+C| Abort["AbortController.abort()"]
    Session --> Runtime["AgentRuntime.streamTurn()"]
    Runtime --> Renderer["TerminalRenderer"]
    Renderer --> Formatter["StreamingMarkdownFormatter\n(liveStreamProse + ttyCodeRedraw)"]
    Formatter --> Highlight["highlightCodeLine()"]
    Formatter --> Box["renderBoxHeader / Line / Footer"]
    Highlight & Box --> Stdout["process.stdout"]
```

---

## 3. Sequence Diagram (Live Streaming & Cancellation)

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer
    participant Input as TerminalInput
    participant Chat as ChatSession
    participant Spin as Spinner
    participant Provider as LLMProvider
    participant Fmt as StreamingMarkdownFormatter
    participant Out as process.stdout

    User->>Input: Type prompt + Enter (with Tab / arrow edits)
    Input-->>Chat: { text: "Write TS add fn", exit: false }
    Chat->>Chat: messages.push({ role: "user", content })
    Chat->>Spin: start("Thinking")
    Chat->>Provider: stream({ model, messages, signal })

    Provider-->>Chat: { type: "response.started" }
    Chat->>Spin: stop()
    Chat->>Out: "\n◆ Syntra\n\n"

    Provider-->>Chat: { type: "content.delta", delta: "Sure, " }
    Chat->>Fmt: processDelta("Sure, ")
    Fmt->>Out: "Sure, " (0ms immediate prose flush)

    Provider-->>Chat: { type: "content.delta", delta: "code fence ts" }
    Chat->>Fmt: processDelta("fence ts")
    Fmt->>Out: "╭── ts ──────────────────────────────────╮\n"

    Provider-->>Chat: { type: "content.delta", delta: "const add = (a: number) => a" }
    Chat->>Fmt: processDelta(...)
    Fmt->>Out: "│  const add = (a: number) => a          │\n" (syntax colored)

    Provider-->>Chat: { type: "response.completed", response }
    Chat->>Fmt: flush() -> reset()
    Fmt->>Out: "╰────────────────────────────────────────╯\n\n"
    Chat->>Chat: messages.push({ role: "assistant", content })
```

---

## 4. Data Flow Through `StreamingMarkdownFormatter`

1. **Chunk 1 (`"Here is "`)**: `isPotentialBlockStart("Here is ")` is `false`, so `liveStreamProse` immediately writes `"Here is "` to `process.stdout` with zero newline wait.
2. **Chunk 2 (`"\n```ts\n"`)**: Matches fence open; emits `renderBoxHeader("ts")` immediately and switches `inCodeBlock = true`.
3. **Chunk 3 (`"const x = "`)**: Inside code block on TTY (`ttyCodeRedraw: true`), `highlightCodeLine("const x = ", "ts")` colorizes `const` and `=`, wraps inside `renderBoxLine()`, and updates the terminal line in place using `\r\x1b[2K`.
4. **Chunk 4 (`"42;\n"`)**: Finalizes line `1` with `\r\x1b[2K` + highlighted `renderBoxLine` + `\n`.
5. **Chunk 5 (`"```\n"`)**: Closes the box with `renderBoxFooter()`.
6. **Non-delta fallback (`F-01`)**: If a provider emits `response.started` then `response.completed` with no `content.delta` events, `ChatSession` checks `!currentTurnHasDelta && event.response.content` and renders the fallback response.
7. **Error / Cancel Rollback (`F-06`)**: If an error or cancellation aborts before completion, `dropUnansweredUserTurn()` pops the unanswered trailing `user` message so the next turn never sends consecutive `[user, user]` messages.

---

## Source Map
- [chat-session.ts](file:///Users/yash/agent-syntra/apps/cli/src/chat/chat-session.ts)
- [terminal-input.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/terminal-input.ts)
- [terminal-renderer.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/terminal-renderer.ts)
- [markdown-formatter.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/markdown-formatter.ts)
- [code-highlighter.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/code-highlighter.ts)
- [box-frame.ts](file:///Users/yash/agent-syntra/apps/cli/src/ui/box-frame.ts)
