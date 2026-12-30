import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from '@repo/shared';

/**
 * Runtime config comes from environment variables. For local development the
 * CLI also loads a `.env` file from the current working directory when
 * `loadConfig()` is called with the real process environment; explicit shell
 * variables always win over file values. Production should inject real
 * environment variables instead of relying on a committed/local file. No
 * secret values belong in the repo. See .env.example for the variable names.
 */
const envSchema = z.object({
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppConfig = z.infer<typeof envSchema>;

export interface LoadConfigOptions {
  /** Explicit .env path to load, or false to disable file loading. */
  envFile?: string | false;
}

/** Minimal .env parser for local development (comments, export, quotes). */
export function parseEnvFile(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice('export '.length).trim();

    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    const rawValue = line.slice(eq + 1).trim();
    let value: string;
    if (rawValue.startsWith('"') || rawValue.startsWith("'")) {
      const quote = rawValue[0]!;
      const end = rawValue.indexOf(quote, 1);
      value = end >= 0 ? rawValue.slice(1, end) : rawValue.slice(1);
      if (quote === '"') value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
    } else {
      value = rawValue.split(/\s#/)[0]!.trim();
    }
    out[key] = value;
  }
  return out;
}

function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  try {
    return parseEnvFile(readFileSync(path, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Cannot read .env file "${path}": ${msg}`, { cause: err });
  }
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  options: LoadConfigOptions = {},
): AppConfig {
  const envFile =
    options.envFile === false
      ? undefined
      : typeof options.envFile === 'string'
        ? resolve(options.envFile)
        : env === process.env
          ? resolve(process.cwd(), '.env')
          : undefined;

  const fileEnv = envFile ? readEnvFile(envFile) : {};
  const merged: Record<string, string | undefined> = { ...fileEnv, ...env };
  const parsed = envSchema.safeParse({ LOG_LEVEL: merged.LOG_LEVEL || undefined });
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${msg}`);
  }
  return parsed.data;
}
