import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Command } from 'commander';
import { CompositeCredentialStore, ConfigManager, DEFAULT_CONFIG } from '@syntra/config';
import { ProviderRegistry, MockLLMProvider } from '@syntra/providers';
import { InvalidConfigurationError } from '@syntra/core';
import {
  parseConfigValue,
  registerConfigCommand,
} from '../apps/cli/src/commands/config.js';
import { registerProvidersCommand } from '../apps/cli/src/commands/providers.js';
import { TerminalRenderer } from '../apps/cli/src/ui/terminal-renderer.js';

describe('CLI commands & config parsing', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'syntra-cli-cmd-'));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('parses config values by expected key type and rejects empty strings', () => {
    expect(() => parseConfigValue('defaultModel', '')).toThrow(InvalidConfigurationError);
    expect(() => parseConfigValue('defaultProvider', '   ')).toThrow(InvalidConfigurationError);
    expect(parseConfigValue('defaultModel', '123')).toBe('123');
    expect(parseConfigValue('streaming', 'true')).toBe(true);
    expect(parseConfigValue('streaming', 'false')).toBe(false);
    expect(() => parseConfigValue('streaming', 'yes')).toThrow(InvalidConfigurationError);
    expect(() => parseConfigValue('temperature', '')).toThrow(InvalidConfigurationError);
    expect(parseConfigValue('temperature', '0.6')).toBe(0.6);
  });

  it('resets configuration to DEFAULT_CONFIG via config reset', async () => {
    const configManager = new ConfigManager(tempDir);
    await configManager.saveConfig({
      defaultProvider: 'gemini',
      defaultModel: 'gemini-2.5-pro',
      streaming: false,
    });

    const program = new Command();
    registerConfigCommand(program, configManager, new TerminalRenderer());
    await program.parseAsync(['node', 'syntra', 'config', 'reset']);

    const loaded = await configManager.loadConfig();
    expect(loaded).toEqual(DEFAULT_CONFIG);
  });

  it('removes stored credentials via providers remove', async () => {
    const credPath = path.join(tempDir, 'credentials.json');
    const store = new CompositeCredentialStore(credPath);
    await store.set('openai', 'sk-stored-key-1234567890');
    expect(await store.has('openai')).toBe(true);

    const registry = new ProviderRegistry();
    registry.register(new MockLLMProvider({ id: 'mock' }));

    const program = new Command();
    registerProvidersCommand(program, store, registry, new TerminalRenderer());
    await program.parseAsync(['node', 'syntra', 'providers', 'remove', 'openai']);

    expect(await store.has('openai')).toBe(false);
  });
});
