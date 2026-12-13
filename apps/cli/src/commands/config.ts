import { Command } from 'commander';
import pc from 'picocolors';
import {
  AppConfigKey,
  ConfigManager,
  DEFAULT_CONFIG,
  isAppConfigKey,
} from '@syntra/config';
import { InvalidConfigurationError } from '@syntra/core';
import { TerminalRenderer } from '../ui/terminal-renderer.js';

export function parseConfigValue(key: AppConfigKey, rawValue: string): string | boolean | number {
  const trimmed = rawValue.trim();

  switch (key) {
    case 'defaultProvider':
    case 'defaultModel': {
      if (!trimmed) {
        throw new InvalidConfigurationError(`Configuration key '${key}' cannot be empty.`);
      }
      return trimmed;
    }

    case 'streaming': {
      const lower = trimmed.toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
      throw new InvalidConfigurationError(
        `Invalid boolean value '${rawValue}' for 'streaming'. Use 'true' or 'false'.`
      );
    }

    case 'temperature':
    case 'maxOutputTokens': {
      if (!trimmed) {
        throw new InvalidConfigurationError(`Configuration key '${key}' requires a number.`);
      }
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        throw new InvalidConfigurationError(
          `Invalid numeric value '${rawValue}' for '${key}'.`
        );
      }
      return num;
    }
  }
}

export function registerConfigCommand(
  program: Command,
  configManager: ConfigManager,
  renderer: TerminalRenderer
): void {
  const configCmd = program
    .command('config')
    .description('Manage Syntra configuration');

  configCmd
    .command('list', { isDefault: true })
    .description('Display all current configuration settings')
    .action(async () => {
      try {
        const config = await configManager.loadConfig();
        console.log();
        console.log(pc.bold(pc.cyan('Syntra Configuration:')));
        console.log();
        console.log(`  Config Dir:       ${thisDir(configManager.getConfigDir())}`);
        console.log(`  Config Path:      ${configManager.getConfigPath()}`);
        console.log(`  Default Provider: ${pc.green(config.defaultProvider)}`);
        console.log(`  Default Model:    ${pc.blue(config.defaultModel)}`);
        console.log(`  Streaming:        ${config.streaming ? pc.green('enabled') : pc.red('disabled')}`);
        if (config.temperature !== undefined) {
          console.log(`  Temperature:      ${config.temperature}`);
        }
        if (config.maxOutputTokens !== undefined) {
          console.log(`  Max Output Tokens:${config.maxOutputTokens}`);
        }
        console.log();
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });

  configCmd
    .command('get <key>')
    .description('Get a configuration value')
    .action(async (key: string) => {
      try {
        const config = await configManager.loadConfig();
        const value = (config as unknown as Record<string, unknown>)[key];
        if (value === undefined) {
          console.log(pc.yellow(`Configuration key '${key}' is not set.`));
        } else {
          console.log(`${key} = ${String(value)}`);
        }
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });

  configCmd
    .command('set <key> <value>')
    .description('Set a configuration value')
    .action(async (key: string, value: string) => {
      try {
        if (!isAppConfigKey(key)) {
          renderer.renderError(
            new InvalidConfigurationError(
              `Unknown configuration key '${key}'. Valid keys: defaultProvider, defaultModel, streaming, temperature, maxOutputTokens.`
            )
          );
          return;
        }

        const parsedValue = parseConfigValue(key, value);
        await configManager.updateConfig({
          [key]: parsedValue,
        });
        renderer.renderSuccess(`Updated ${key} to ${String(parsedValue)}`);
        console.log(pc.dim(`Saved to ${configManager.getConfigPath()}`));
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });

  configCmd
    .command('reset')
    .description('Reset configuration to defaults')
    .action(async () => {
      try {
        await configManager.saveConfig(DEFAULT_CONFIG);
        renderer.renderSuccess('Configuration reset to defaults.');
        console.log(pc.dim(`Saved to ${configManager.getConfigPath()}`));
      } catch (err: unknown) {
        renderer.renderError(err);
      }
    });

  function thisDir(dir: string): string {
    return dir;
  }
}
