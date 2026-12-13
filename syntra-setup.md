How to enable syntra globally (one-time setup)

From the repository root, choose whichever option you prefer.

Option 1: Add a global alias in your `~/.zshrc` (easiest)

```bash
echo "alias syntra=\"$(pwd)/apps/cli/dist/index.js\"" >> ~/.zshrc && source ~/.zshrc
```

Option 2: Put it into `/usr/local/bin` (system standard)

```bash
sudo ln -sf "$(pwd)/apps/cli/dist/index.js" /usr/local/bin/syntra
```

Option 3: Configure pnpm's global bin directory

```bash
pnpm setup
source ~/.zshrc
cd apps/cli && pnpm link --global
```

Test it:

Open any terminal window and run:

```bash
syntra
```

You will enter the Syntra session directly without `pnpm`.
