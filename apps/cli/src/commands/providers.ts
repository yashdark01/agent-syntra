import { Command } from 'commander';
import pc from 'picocolors';
import { CompositeCredentialStore, getEnvVarForProvider } from '@syntra/config';
import { ProviderRegistry } from '@syntra/providers';
import { TerminalRenderer } from '../ui/terminal-renderer.js';

export function registerProvidersCommand(
  program: Command,
  credentialStore: CompositeCredentialStore,
  providerRegistry: ProviderRegistry,
  renderer: TerminalRenderer
): void {
  const providersCmd = program
    .command('providers')
    .description('Manage and inspect registered LLM providers and credentials');

  providersCmd
    .command('list', { isDefault: true })
    .description('List registered LLM providers and credential status')
    .action(async () => {
      try {
        console.log();
        console.log(pc.bold(pc.cyan('Registered LLM Providers:')));
        console.log();

        const debug = process.env.SYNTRA_DEBUG === '1' || process.env.SYNTRA_DEBUG === 'true';
        const providers = providerRegistry.list().filter((p) => p.id !== 'mock' || debug);

        for (const provider of providers) {
          let statusBadge: string;
          let sourceInfo: string;

          if (provider.id === 'ollama') {
            let isRunning = false;
            try {
              isRunning = await provider.validateCredentials();
            } catch {
              isRunning = false;
            }
            statusBadge = isRunning
              ? pc.green('✓ active')
              : pc.yellow('⚠ offline');
            sourceInfo = isRunning
              ? pc.dim('(local daemon at http://127.0.0.1:11434)')
              : pc.dim('(start with `ollama serve`)');
          } else if (provider.id === 'mock') {
            statusBadge = pc.green('✓ ready');
            sourceInfo = pc.dim('(offline test provider)');
          } else {
            const hasKey = await credentialStore.has(provider.id);
            const isFromEnv = await credentialStore.isFromEnv(provider.id);
            const envVar = getEnvVarForProvider(provider.id);

            statusBadge = hasKey
              ? pc.green('✓ configured')
              : pc.red('✗ missing credentials');

            sourceInfo = hasKey
              ? isFromEnv
                ? pc.dim(`(via ${envVar})`)
                : pc.dim('(stored in ~/.syntra/credentials.json)')
              : pc.dim(`(set ${envVar} or run syntra init)`);
          }

          console.log(`  ${pc.bold(provider.displayName.padEnd(18))} [${provider.id}]`);
          console.log(`    Status:      ${statusBadge} ${sourceInfo}`);

          try {
            const models = await provider.listModels();
            console.log(`    Models:      ${pc.dim(models.map((m) => m.id).join(', '))}`);
          } catch {
            // Ignore model listing errors if offline
          }
          console.log();
        }
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });

  providersCmd
    .command('remove <provider>')
    .description('Remove stored local credentials for a provider')
    .action(async (providerId: string) => {
      try {
        const normalized = providerId.toLowerCase();
        await credentialStore.delete(normalized);
        renderer.renderSuccess(`Removed stored credentials for '${normalized}'.`);

        if (await credentialStore.isFromEnv(normalized)) {
          const envVar = getEnvVarForProvider(normalized);
          renderer.renderWarning(
            `Environment variable ${envVar} is still set and will remain active.`
          );
        }
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });
}
