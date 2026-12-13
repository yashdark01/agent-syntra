# Feature Guide: CLI Commands, Configuration & Slash Commands

Syntra exposes both **non-interactive CLI subcommands** (for scripting, inspection, and configuration management) and **in-session slash commands** inside the interactive REPL.

---

## 1. User Flow Diagram

```mermaid
flowchart TD
    CLI(["User runs syntra <args>"]) --> Route{"Which command?"}
    Route -->|"default or chat"| Chat["runChatSession()\nLoad config -> check credentials -> REPL"]
    Route -->|"init"| Init["OnboardingWizard -> save config & credentials"]
    Route -->|"config list/get/set/reset"| Cfg["parseConfigValue() -> AppConfigSchema -> config.json"]
    Route -->|"providers list/remove"| Prov["Check env/file status or delete stored key"]
    Route -->|"models [-p provider]"| Mod["provider.listModels() -> capability table"]

    Chat --> REPL{"Slash command in REPL?"}
    REPL -->|"/"| Picker["Open interactive radio picker"]
    REPL -->|"/provider [id]"| SwitchProv["Update activeProviderId + retain or switch model + save config"]
    REPL -->|"/model [id]"| SwitchMod["Update activeModelId + save config"]
    REPL -->|"/status"| StatusBox["Render BoxFrame with provider, model, workspace, messages & tokens"]
    REPL -->|"/clear"| ClearHist["Clear in-memory messages"]
    REPL -->|"/config"| ShowCfg["Print resolved ConfigManager values"]
    REPL -->|"/exit or /quit"| Exit["Print Goodbye -> close stdin -> exit 0"]
```

---

## 2. Component Architecture

```mermaid
flowchart LR
    Index["apps/cli/src/index.ts\nCommander + ProviderRegistry"] --> ConfigCmd["commands/config.ts\nparseConfigValue + list/get/set/reset"]
    Index --> ProvCmd["commands/providers.ts\nlist + remove"]
    Index --> ModelsCmd["commands/models.ts\nmodels"]
    Index --> ChatCmd["commands/chat.ts\nrunChatSession"]
    ChatCmd --> Session["ChatSession"]
    Session --> Slash["SlashCommandHandler\n(/help, /clear, /provider, /model, /config, /status, /exit)"]
    ConfigCmd & Slash --> CfgMgr["ConfigManager (@syntra/config)"]
    ProvCmd --> Store["CompositeCredentialStore (@syntra/config)"]
```

---

## 3. Sequence Diagram (`syntra config set` & `/provider`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer
    participant Cmd as config.ts
    participant Parser as parseConfigValue
    participant Mgr as ConfigManager
    participant Disk as ~/.syntra/config.json

    User->>Cmd: syntra config set defaultModel 123
    Cmd->>Parser: parseConfigValue("defaultModel", "123")
    Note over Parser: Keeps "123" as string (rejects empty "")
    Parser-->>Cmd: "123"
    Cmd->>Mgr: updateConfig({ defaultModel: "123" })
    Mgr->>Mgr: AppConfigSchema.parse(updated)
    Mgr->>Disk: writeFile(config.json)
    Cmd-->>User: "✓ Updated defaultModel to 123"
```

---

## 4. Configuration Precedence & Valid Keys

| Key | Type | Validated By | Example |
| :--- | :--- | :--- | :--- |
| `defaultProvider` | `string` (non-empty) | `AppConfigSchema` | `"gemini"` |
| `defaultModel` | `string` (non-empty) | `AppConfigSchema` | `"gemini-3.8-flash"` |
| `streaming` | `boolean` (`"true"` / `"false"`) | `parseConfigValue` + Zod | `true` |
| `temperature` | `number` (`0` – `2`, optional) | `parseConfigValue` + Zod | `0.7` |
| `maxOutputTokens` | `number` (`> 0`, optional) | `parseConfigValue` + Zod | `4096` |

### Example `syntra models -p gemini` Output Data
Each `ModelInfo` returned by `provider.listModels()` is formatted cleanly:
```json
{
  "id": "gemini-3.8-flash",
  "provider": "gemini",
  "displayName": "Gemini 3.8 Flash",
  "contextWindow": 1048576,
  "capabilities": {
    "streaming": true,
    "tools": true,
    "reasoning": false,
    "vision": true,
    "structuredOutput": true
  }
}
```

### Example `/status` Data Flow
`SlashCommandHandler` resolves `provider.displayName` from `ProviderRegistry`, combines it with `activeModelId`, `workspaceDir`, `messages.length`, and accumulated `totalUsage`, and renders a `renderBoxHeader` / `renderBoxLine` / `renderBoxFooter` card with `overflow: 'truncate'` on the workspace path so the right border stays aligned.

---

## Source Map
- [index.ts](file:///Users/yash/agent-syntra/apps/cli/src/index.ts)
- [config.ts](file:///Users/yash/agent-syntra/apps/cli/src/commands/config.ts)
- [providers.ts](file:///Users/yash/agent-syntra/apps/cli/src/commands/providers.ts)
- [models.ts](file:///Users/yash/agent-syntra/apps/cli/src/commands/models.ts)
- [slash-commands.ts](file:///Users/yash/agent-syntra/apps/cli/src/chat/slash-commands.ts)
- [schema.ts](file:///Users/yash/agent-syntra/packages/config/src/schema.ts)
