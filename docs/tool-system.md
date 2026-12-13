# Tool System

Syntra's tool system lets an LLM inspect files, edit code, search repositories, and execute shell commands safely inside the user's workspace. Provider adapters only see JSON Schema `ToolDefinition`s, while `@syntra/core` handles registration, argument checking, permission authorization, and execution.

---

## 1. Architecture & Component Responsibilities

```mermaid
flowchart LR
    LLM["LLMProvider Adapter\n(sees ToolDefinition only)"] -->|emits tool.call| Runtime["AgentRuntime"]
    Runtime -->|validates call| Exec["ToolExecutor"]
    Exec -->|looks up tool| Reg["ToolRegistry\n(9 Builtin Tools)"]
    Exec -->|checks risk| Perm["PermissionEngine\n(read=allow, write/execute=prompt)"]
    Exec -->|runs tool.execute| Tools["Builtin Tool Implementation"]
    Tools -->|verifies path| WS["resolveSafeWorkspacePath\n(fs.realpath Boundary)"]
```

---

## 2. Core Contracts (`packages/core/src/types/tool.ts`)

| Type | Purpose |
| :--- | :--- |
| `ToolDefinition` | `{ name, description, parameters: JsonSchema }` sent to LLM providers in `LLMRequest.tools` |
| `ToolRisk` | `'read' \| 'write' \| 'execute'` classification evaluated by `PermissionAuthorizer` |
| `Tool` | `{ definition, risk, execute(input, context) }` registered in `ToolRegistry` |
| `ToolCall` | `{ id, name, arguments }` requested by the model |
| `ToolResult` | `{ ok, output, error?, metadata? }` returned by `ToolExecutor` |

---

## 3. Builtin Tools Catalog (`createBuiltinTools()`)

| Tool | Risk | Key Inputs | Behavior |
| :--- | :--- | :--- | :--- |
| `read_file` | `read` | `path`, `startLine?`, `endLine?` | Reads UTF-8 text with 1-based line numbers |
| `write_file` | `write` | `path`, `content` | Creates parent dirs (`mkdir -p`), writes file, returns unified diff metadata |
| `apply_patch` | `write` | `path`, `oldText`/`newText` or `edits[]` | Exact unique match search-and-replace + unified diff output |
| `file_exists` | `read` | `path` | Checks workspace path existence (`"true"` / `"false"`) |
| `get_file_info` | `read` | `path` | Returns kind (`file`/`directory`/`other`), byte size, mtime |
| `list_directory` | `read` | `path?`, `recursive?`, `maxEntries?` | Sorted listing skipping `.git`, `node_modules`, `dist`, `.turbo`, `.next` |
| `search_files` | `read` | `pattern`, `path?`, `maxResults?` | Substring or glob (`*.ts`, `**/*.md`) path matching |
| `search_text` | `read` | `query`, `path?`, `regex?`, `caseSensitive?` | Line search skipping binaries and files `> 512 KB` |
| `run_command` | `execute` | `command`, `cwd?`, `timeoutMs?` | Shell execution inside workspace with timeout & secret redaction |

---

## 4. Schema Converters (`packages/core/src/tools/schema-converter.ts`)

- `toOpenAIFunction(def)` → OpenAI / Groq / Ollama `tools` format
- `toAnthropicTool(def)` → Anthropic `input_schema` tool format
- `toGeminiFunctionDeclaration(def)` → Gemini `parametersJsonSchema` declaration

---

## 5. Tool Execution Sequence (`ToolExecutor.execute`)

```mermaid
sequenceDiagram
    participant R as AgentRuntime
    participant E as ToolExecutor
    participant Reg as ToolRegistry
    participant P as PermissionAuthorizer
    participant T as Tool

    R->>E: execute(call, context)
    E->>Reg: get(call.name)
    alt Unknown tool
        E-->>R: { ok: false, error: "Unknown tool..." }
    end
    E->>E: Check definition.parameters.required
    alt Missing required arg
        E-->>R: { ok: false, error: "Missing required argument(s)..." }
    end
    opt authorizer configured
        E->>P: authorize({ toolName, risk, input })
        alt decision === "deny"
            E-->>R: { ok: false, error: "Permission denied..." }
        end
    end
    E->>T: execute(call.arguments, context)
    T-->>E: ToolResult
    E-->>R: ToolResult (or { ok: false, error } if thrown)
```

For full multi-turn JSON payloads, see [Tool Calling & Agent Loop](./features/tool-calling-and-agent-loop.md).
