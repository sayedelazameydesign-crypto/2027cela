import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig, parseEnvFile } from './config';

describe('parseEnvFile', () => {
  it('handles comments, export, quotes, inline comments, and malformed lines', () => {
    expect(
      parseEnvFile(
        [
          '# comment',
          '',
          'LOG_LEVEL=debug',
          'export EXAMPLE_API_TOKEN="secret value"',
          "QUOTED='single'",
          'INLINE=value # trailing comment',
          'MALFORMED_WITHOUT_EQUALS',
          '9BAD=nope',
        ].join('\n'),
      ),
    ).toEqual({
      LOG_LEVEL: 'debug',
      EXAMPLE_API_TOKEN: 'secret value',
      QUOTED: 'single',
      INLINE: 'value',
    });
  });
});

describe('loadConfig', () => {
  it('loads LOG_LEVEL from an explicit .env file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-config-'));
    try {
      const envFile = join(dir, '.env');
      writeFileSync(envFile, 'LOG_LEVEL=warn\n');
      expect(loadConfig({}, { envFile })).toEqual({ LOG_LEVEL: 'warn' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('explicit environment wins over .env file values', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-config-'));
    try {
      const envFile = join(dir, '.env');
      writeFileSync(envFile, 'LOG_LEVEL=warn\n');
      expect(loadConfig({ LOG_LEVEL: 'error' }, { envFile })).toEqual({ LOG_LEVEL: 'error' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not read a .env file for a custom env object unless one is requested', () => {
    expect(loadConfig({})).toEqual({ LOG_LEVEL: 'info' });
    expect(loadConfig({ LOG_LEVEL: 'debug' }, { envFile: false })).toEqual({
      LOG_LEVEL: 'debug',
    });
  });
});
