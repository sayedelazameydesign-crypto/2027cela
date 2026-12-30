/**
 * Structured, secret-safe logger.
 *
 * - Emits one JSON object per line (easy to parse in CI / log systems).
 * - Deep-redacts values whose keys look like secrets, including inside
 *   arrays and nested objects, and scrubs secret-looking substrings out of
 *   free-form strings (log messages, error messages, plain string values).
 * - Handles cyclic structures, `Error` objects, `BigInt`s, and very deep
 *   objects without throwing or blowing the stack: the output is always
 *   JSON-stringifiable.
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

const REDACTED = '[redacted]';
const CIRCULAR = '[circular]';
const TRUNCATED = '[truncated]';
const MAX_DEPTH = 10;

// Keys that are very likely to carry secrets. Matched case-insensitively.
// Deliberately broad on security-adjacent names (sessionKey, authCode, ...):
// an occasional over-redaction in logs is cheaper than a leaked credential.
const SECRET_KEY_PATTERN =
  /(secret|token|api[_-]?key|password|passwd|authorization|credential|private[_-]?key|cookie|session[_-]?id|session[_-]?key|auth[_-]?code|access[_-]?code|access[_-]?key|credit[_-]?card|cvv)/i;

// Secret-looking substrings inside free-form text, e.g. "Authorization:
// Bearer abc123" or "api_key=xyz.789". The captured prefix is kept so the
// log stays readable; only the credential itself is replaced.
const SECRET_TEXT_PATTERNS: RegExp[] = [
  /(\bBearer\s+)[^\s"']+/gi,
  /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|passwd|authorization|credential)\s*[:=]\s*)[^\s"',;]+/gi,
];

/** Remove credential-looking substrings from a free-form string. */
export function scrubString(value: string): string {
  let out = value;
  for (const pattern of SECRET_TEXT_PATTERNS) {
    out = out.replace(pattern, `$1${REDACTED}`);
  }
  return out;
}

function redactValue(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (value === null || value === undefined) return value;
  switch (typeof value) {
    case 'string':
      return scrubString(value);
    case 'bigint':
      return value.toString();
    case 'number':
    case 'boolean':
      return value;
    case 'function':
    case 'symbol':
      return `[${typeof value}]`;
    default:
      break;
  }

  if (value instanceof Date) return value;
  if (depth > MAX_DEPTH) return TRUNCATED;
  if (seen.has(value)) return CIRCULAR;
  seen.add(value);

  try {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: scrubString(value.message),
        stack: value.stack ? scrubString(value.stack) : undefined,
      };
    }
    if (Array.isArray(value)) {
      return value.map((item) => redactValue(item, seen, depth + 1));
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY_PATTERN.test(key) ? REDACTED : redactValue(entry, seen, depth + 1);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/**
 * Recursively redact a log metadata object: secret-looking keys, secret-
 * looking substrings in strings and error messages, and cyclic references.
 * Returns a new, JSON-safe object (or `undefined` for `undefined` input).
 */
export function redact(
  meta: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!meta) return meta;
  return redactValue(meta, new WeakSet(), 0) as Record<string, unknown>;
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
      msg: scrubString(message),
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
