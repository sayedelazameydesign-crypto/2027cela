import { describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveWithinRoot } from './paths';

function setup(): { root: string; outside: string } {
  const base = mkdtempSync(join(tmpdir(), 'pathguard-'));
  const root = join(base, 'root');
  const outside = join(base, 'outside');
  mkdirSync(root);
  mkdirSync(outside);
  writeFileSync(join(root, 'inside.json'), '[]');
  writeFileSync(join(outside, 'secret.json'), '[]');
  return { root, outside };
}

describe('resolveWithinRoot', () => {
  it('allows existing files inside the root (relative and absolute forms)', () => {
    const { root } = setup();
    const expected = realpathSync(join(root, 'inside.json'));
    expect(resolveWithinRoot(root, 'inside.json')).toBe(expected);
    expect(resolveWithinRoot(root, join(root, 'inside.json'))).toBe(expected);
  });

  it('allows not-yet-existing nested paths inside the root (new report files)', () => {
    const { root } = setup();
    expect(resolveWithinRoot(root, 'nested/deep/report.md')).toBe(
      join(realpathSync(root), 'nested', 'deep', 'report.md'),
    );
  });

  it('rejects ../ traversal and absolute paths outside the root', () => {
    const { root, outside } = setup();
    expect(() => resolveWithinRoot(root, '../outside/secret.json')).toThrow(
      /escapes the allowed root/,
    );
    expect(() => resolveWithinRoot(root, join(outside, 'secret.json'))).toThrow(
      /escapes the allowed root/,
    );
  });

  it('rejects a symlink inside the root that points outside it', () => {
    const { root, outside } = setup();
    symlinkSync(join(outside, 'secret.json'), join(root, 'link.json'));
    expect(() => resolveWithinRoot(root, 'link.json')).toThrow(/escapes the allowed root/);
  });

  it('rejects escapes through a symlinked directory for new files', () => {
    const { root, outside } = setup();
    symlinkSync(outside, join(root, 'linkdir'), 'dir');
    expect(() => resolveWithinRoot(root, 'linkdir/new-report.md')).toThrow(
      /escapes the allowed root/,
    );
  });

  it('allows a symlink that resolves inside the root', () => {
    const { root } = setup();
    symlinkSync(join(root, 'inside.json'), join(root, 'alias.json'));
    expect(resolveWithinRoot(root, 'alias.json')).toBe(realpathSync(join(root, 'inside.json')));
  });
});
