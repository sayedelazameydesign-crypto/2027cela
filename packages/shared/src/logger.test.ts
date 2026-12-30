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

  it('redacts secrets inside arrays and nested arrays', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
    log.info('arrays', { list: [{ token: 'x' }, [{ password: 'p' }], 'ok'] });
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.list[0].token).toBe('[redacted]');
    expect(parsed.list[1][0].password).toBe('[redacted]');
    expect(parsed.list[2]).toBe('ok');
  });

  it('handles cyclic objects without throwing and marks the cycle', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
    const obj: Record<string, unknown> = { name: 'x' };
    obj.self = obj;
    expect(() => log.info('cycle', { obj })).not.toThrow();
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.obj.name).toBe('x');
    expect(parsed.obj.self).toBe('[circular]');
  });

  it('scrubs credentials out of messages, strings, and Error objects', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
    log.error('failed Bearer abc123', {
      err: new Error('request failed with api_key=xyz.789'),
      note: 'Authorization: Bearer tok_1',
    });
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.msg).not.toContain('abc123');
    expect(parsed.msg).toContain('[redacted]');
    expect(parsed.err.name).toBe('Error');
    expect(parsed.err.message).not.toContain('xyz.789');
    expect(parsed.note).not.toContain('tok_1');
  });

  it('redacts sessionKey/authCode-style keys, including inside arrays', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
    log.info('keys', {
      sessionKey: 'abc123',
      authCode: 'xyz',
      accessCode: 'q',
      list: [{ sessionKey: 'in-array' }],
    });
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.sessionKey).toBe('[redacted]');
    expect(parsed.authCode).toBe('[redacted]');
    expect(parsed.accessCode).toBe('[redacted]');
    expect(parsed.list[0].sessionKey).toBe('[redacted]');
  });

  it('does not crash on BigInt values', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'debug', sink: (l) => lines.push(l) });
    expect(() => log.info('big', { n: 10n })).not.toThrow();
    expect(JSON.parse(lines[0]!).n).toBe('10');
  });
});
