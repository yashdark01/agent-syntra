# Module Guide: `@syntra/config` (`packages/config`)

`@syntra/config` separates **non-sensitive preferences** (`~/.syntra/config.json`) from **encrypted secrets** (`~/.syntra/credentials.json`) and supports environment variable overrides for CI/Docker and local development.

---

## 1. Internal Module Architecture

```mermaid
flowchart TD
    Entry["packages/config/src/index.ts"] --> Schema["schema.ts\nAppConfigSchema, DEFAULT_CONFIG, isAppConfigKey"]
    Entry --> Mgr["config-manager.ts\nConfigManager"]
    Entry --> Creds["credentials.ts\nCredentialStore, EnvCredentialStore, EncryptedFileCredentialStore, CompositeCredentialStore"]

    Mgr --> Schema
    Mgr -->|reads/writes| ConfigFile["~/.syntra/config.json"]
    Creds -->|reads env| EnvVars["process.env (OPENAI_API_KEY, etc.)"]
    Creds -->|AES-256-GCM 0600| CredFile["~/.syntra/credentials.json"]
```

---

## 2. Configuration Precedence (`ConfigManager`)

`ConfigManager.loadConfig()` merges values in strict priority order:

1. **Environment variables** (`SYNTRA_DEFAULT_PROVIDER`, `SYNTRA_DEFAULT_MODEL`)
2. **User file** (`$SYNTRA_CONFIG_DIR/config.json` or `~/.syntra/config.json`)
3. **Built-in defaults** (`DEFAULT_CONFIG`: `{ defaultProvider: "openai", defaultModel: "gpt-4o", streaming: true }`)

Example `~/.syntra/config.json`:
```json
{
  "defaultProvider": "gemini",
  "defaultModel": "gemini-3.8-flash",
  "streaming": true,
  "temperature": 0.7,
  "maxOutputTokens": 4096
}
```

---

## 3. Encrypted Credential Flow (`CompositeCredentialStore`)

```mermaid
flowchart TD
    Get["store.get(provider)"] --> EnvCheck{"Env var set?\n(e.g. GEMINI_API_KEY)"}
    EnvCheck -->|Yes| ReturnEnv["Return env key\n(isFromEnv = true)"]
    EnvCheck -->|No| ReadFile["Read ~/.syntra/credentials.json"]
    ReadFile --> EntryFound{"Encrypted record exists?"}
    EntryFound -->|No| ReturnNull["Return null"]
    EntryFound -->|Yes| Derive["Derive 32-byte key via scryptSync\n(hostname + username + salt)"]
    Derive --> Decrypt["Decrypt AES-256-GCM\nusing stored iv + auth tag"]
    Decrypt --> ReturnKey["Return plaintext API key"]
```

Example encrypted entry inside `~/.syntra/credentials.json` (written with POSIX `0600` permissions):
```json
{
  "gemini": {
    "iv": "a1b2c3d4e5f60718293a4b5c",
    "tag": "9f8e7d6c5b4a3210fedcba9876543210",
    "encrypted": "4c8a19e2..."
  }
}
```

Environment variable lookup (`getEnvVarForProvider`):
- `openai` → `OPENAI_API_KEY`
- `anthropic` → `ANTHROPIC_API_KEY`
- `gemini` / `google` → `GEMINI_API_KEY`
- Any other ID (e.g. `groq`) → `<PROVIDER>_API_KEY` (`GROQ_API_KEY`)
