# Feature Guide: Onboarding & Encrypted Credentials

This guide explains how `syntra init` (and automatic first-run setup) collects provider choices, masks API keys on screen, validates credentials against live endpoints, and encrypts secrets locally in `~/.syntra/credentials.json` without mixing them into `~/.syntra/config.json`.

---

## 1. User Flow Diagram

```mermaid
flowchart TD
    Start(["User runs syntra or syntra init"]) --> Check{"Is config.json valid\nand active provider configured?"}
    Check -->|Yes| Chat(["Launch ChatSession"])
    Check -->|No| Checkbox["Checkbox menu: Select providers\n(Ollama, Groq, Gemini, OpenAI, Anthropic)"]
    Checkbox --> LoopProviders["For each selected provider"]
    LoopProviders --> IsOllama{"Provider === ollama?"}
    IsOllama -->|Yes| PingOllama["GET http://127.0.0.1:11434/api/tags\nSave 'local' marker"]
    IsOllama -->|No| Existing{"Key detected in\nenv or credentials.json?"}
    Existing -->|Yes| KeepOrNew{"Use existing or enter new?"}
    KeepOrNew -->|Use detected| Validate
    KeepOrNew -->|Enter new| MaskInput
    Existing -->|No| MaskInput["askSecret(): masked bullet input"]
    MaskInput --> SaveCred["AES-256-GCM encrypt -> credentials.json (0600)"]
    SaveCred --> Validate["validateCredentials()\n(models.list / OpenAI / Gemini)"]
    Validate -->|Invalid| Confirm{"Save this key anyway?"}
    Confirm -->|No| Abort(["Delete unsaved key & abort"])
    Confirm -->|Yes| DefaultPick
    Validate -->|Valid| DefaultPick["Pick default provider & default model"]
    PingOllama --> DefaultPick
    DefaultPick --> SaveCfg["Save ~/.syntra/config.json"]
    SaveCfg --> Ready(["Display '✓ Syntra is ready'"])
```

---

## 2. Component Architecture

```mermaid
flowchart LR
    Wizard["OnboardingWizard\n(apps/cli/src/onboarding/onboarding-wizard.ts)"] --> Input["TerminalInput\n(checkbox, select, askSecret, confirm)"]
    Wizard --> Spin["Spinner"]
    Wizard --> Reg["ProviderRegistry\n(@syntra/providers)"]
    Wizard --> CredStore["CompositeCredentialStore\n(@syntra/config)"]
    Wizard --> CfgMgr["ConfigManager\n(@syntra/config)"]

    CredStore --> Env["EnvCredentialStore\n(OPENAI_API_KEY, GEMINI_API_KEY...)"]
    CredStore --> EncFile["EncryptedFileCredentialStore\n(~/.syntra/credentials.json)"]
```

---

## 3. Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer
    participant Wiz as OnboardingWizard
    participant UI as TerminalInput
    participant Store as CompositeCredentialStore
    participant Adapter as AnthropicProvider
    participant API as Anthropic API
    participant Cfg as ConfigManager

    User->>Wiz: syntra init
    Wiz->>UI: checkbox("Which providers do you want to configure?")
    UI-->>Wiz: ["anthropic"]

    Wiz->>Store: get("anthropic")
    Store-->>Wiz: null (not in env or file)
    Wiz->>UI: askSecret("API key: ")
    Note over UI: Raw mode echoes "•" per character
    UI-->>Wiz: "sk-ant-api03-..."

    Wiz->>Store: set("anthropic", apiKey)
    Store->>Store: AES-256-GCM encrypt & chmod 0600

    Wiz->>Adapter: validateCredentials()
    Adapter->>API: client.models.list({ limit: 1 })
    API-->>Adapter: 200 OK
    Adapter-->>Wiz: true

    Wiz->>Adapter: listModels()
    Adapter-->>Wiz: ModelInfo[]
    Wiz->>UI: select("Default model:", choices)
    UI-->>Wiz: "claude-3-7-sonnet-20250219"

    Wiz->>Cfg: saveConfig({ defaultProvider: "anthropic", defaultModel: "...", streaming: true })
```

---

## 4. Data Flow & File Payloads

### Stored Encrypted Secret (`~/.syntra/credentials.json`, mode `0600`)
```json
{
  "anthropic": {
    "iv": "9a1f2c3d4e5b6a7c8d9e0f12",
    "tag": "e4d5c6b7a8901234567890abcdef1234",
    "encrypted": "7f3a19bc..."
  }
}
```

### Stored Public Config (`~/.syntra/config.json`)
```json
{
  "defaultProvider": "anthropic",
  "defaultModel": "claude-3-7-sonnet-20250219",
  "streaming": true
}
```

### Credential Removal (`syntra providers remove anthropic`)
1. `CompositeCredentialStore.delete("anthropic")` removes `"anthropic"` from `credentials.json`.
2. If `ANTHROPIC_API_KEY` is still exported in your shell environment, `isFromEnv("anthropic")` detects it and prints a warning so there are no surprises.

---

## Source Map
- [onboarding-wizard.ts](file:///Users/yash/agent-syntra/apps/cli/src/onboarding/onboarding-wizard.ts)
- [credentials.ts](file:///Users/yash/agent-syntra/packages/config/src/credentials.ts)
- [config-manager.ts](file:///Users/yash/agent-syntra/packages/config/src/config-manager.ts)
- [providers.ts](file:///Users/yash/agent-syntra/apps/cli/src/commands/providers.ts)
