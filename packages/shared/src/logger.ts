/**
 * Structured, secret-safe logger.
 *
 * - Emits one JSON object per line (easy to parse in CI / log systems).
 * - Recursively redacts values whose keys look like secrets.
 * - Never prints raw secrets or sensitive payloads.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

// Keys that are very likely to carry secrets. Matched case-insensitively.
const SECRET_KEY_PATTERN =
  /(secret|token|api[_-]?key|password|passwd|authorization|credential|private[_-]?key)/i;

/** Recursively redact values whose key looks sensitive. Returns a new object. */
export function redact(
  meta: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!meta) return meta;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      out[key] = '[redacted]';
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = redact(value as Record<string, unknown>) ?? {};
    } else {
      out[key] = value;
    }
  }
  return out;
}

export interface LoggerOptions {
  level?: LogLevel;
  /** Where to write a serialized JSON line. Defaults to stdout. */
  sink?: (line: string) => void;
}

export function createLogger(opts: LoggerOptions = {}): Logger {
  const level = opts.level ?? 'info';
  const sink = opts.sink ?? ((line: string) => process.stdout.write(line + '\n'));

  const log = (lvl: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (LEVEL_WEIGHT[lvl] < LEVEL_WEIGHT[level]) return;
    const entry = {
      ts: new Date().toISOString(),
      level: lvl,
      msg: message,
      ...redact(meta),
    };
    sink(JSON.stringify(entry));
  };

  return {
    debug: (m, meta) => log('debug', m, meta),
    info: (m, meta) => log('info', m, meta),
    warn: (m, meta) => log('warn', m, meta),
    error: (m, meta) => log('error', m, meta),
  };
}
