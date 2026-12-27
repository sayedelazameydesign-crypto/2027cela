import { describe, it, expect } from 'vitest';
import { createLogger, redact } from './logger';

describe('logger', () => {
  it('redacts secret keys recursively and keeps other fields', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });

    log.info('test', {
      apiToken: 'secret123',
      nested: { password: 'p', ok: 1 },
      plain: 'visible',
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.msg).toBe('test');
    expect(parsed.apiToken).toBe('[redacted]');
    expect(parsed.nested.password).toBe('[redacted]');
    expect(parsed.nested.ok).toBe(1);
    expect(parsed.plain).toBe('visible');
  });

  it('respects the configured log level', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'warn', sink: (l) => lines.push(l) });

    log.debug('d');
    log.info('i');
    log.warn('w');
    log.error('e');

    expect(lines.map((l) => JSON.parse(l).msg)).toEqual(['w', 'e']);
  });

  it('redact() returns undefined for undefined input', () => {
    expect(redact(undefined)).toBeUndefined();
  });
});
