# Module Guide: `@syntra/shared` (`packages/shared`)

`@syntra/shared` holds cross-cutting, zero-business-logic utilities reused across `@syntra/core`, `@syntra/providers`, and `@syntra/cli`.

---

## 1. Module Map

```mermaid
flowchart LR
    Shared["packages/shared/src/index.ts"] --> Retry["retry/retry.ts\nwithRetry, calculateBackoff, sleep"]
    Shared --> Redact["security/redact.ts\nredactSecret, redactString, sanitizeMetadata"]
    Shared --> Flatten["errors/flatten-error.ts\nflattenNestedErrorMessage"]
    Shared --> Logger["logger/console-logger.ts + logger.ts\nConsoleLogger, defaultLogger"]

    Logger --> Redact
```

---

## 2. Utilities Explained

### A. Exponential Backoff with Jitter (`retry/retry.ts`)
- `calculateBackoff(attempt, initialDelayMs, maxDelayMs, backoffFactor, useJitter)`: computes `min(initial * factor^(attempt - 1), maxDelayMs)` with optional `0.5x`–`1.5x` jitter to avoid thundering-herd retries.
- `sleep(ms, signal)`: aborts immediately if `AbortSignal` fires during a backoff wait.
- `withRetry(operation, options)`: loops up to `maxAttempts` (`3` default), respecting `shouldRetry(error, attempt)` and `onRetry`.

### B. Secret Redaction (`security/redact.ts`)
Automatically detects and masks sensitive tokens before anything hits logs, terminal errors, or shell tool output:
- Recognized patterns: OpenAI (`sk-`, `sk-proj-`), Anthropic (`sk-ant-`), Google (`AIzaSy...`), Groq (`gsk_...`), and `Bearer <token>`.
- `redactSecret("sk-proj-1234567890abcdef")` → `"sk-p••••••••cdef"`
- `sanitizeMetadata(obj)` recursively scrubs any object key in `SENSITIVE_KEYS` (`apikey`, `api_key`, `key`, `secret`, `password`, `token`, `authorization`, `auth`, `credential`, `credentials`) and runs `redactString()` on nested strings and `Error` objects.

### C. Nested JSON Error Flattener (`errors/flatten-error.ts`)
REST gateways (especially Gemini) often wrap errors inside nested JSON strings (`{"error":{"message":"{\"error\":{\"message\":\"...\"}}"}}`). `flattenNestedErrorMessage()` unwraps up to `5` nested JSON layers into a single readable sentence:

```text
Input:  "{\"error\":{\"message\":\"{\\\"error\\\":{\\\"message\\\":\\\"Quota exceeded\\\"}}\"}}"
Output: "Quota exceeded"
```

### D. Logger (`logger/console-logger.ts`)
`ConsoleLogger` filters by `SYNTRA_DEBUG` (`debug` vs `info`) and automatically passes every message through `redactString()` and every metadata payload through `sanitizeMetadata()`.
