import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/**
 * Canonical form of a path: symlinks are resolved for the longest existing
 * prefix; the remaining (not-yet-existing) suffix is appended lexically.
 * This makes the traversal guard symlink-aware without requiring the target
 * to exist yet (e.g. a report file that is about to be written).
 *
 * Residual risk: between this check and the actual I/O, a path component
 * could be swapped for a symlink (classic TOCTOU). For short-lived local
 * CLI file access that window is accepted; callers needing stronger
 * isolation should open with `O_NOFOLLOW` or work in a private directory.
 */
function canonicalize(path: string): string {
  let current = resolve(path);
  const suffix: string[] = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    suffix.unshift(basename(current));
    current = parent;
  }
  const realBase = existsSync(current) ? realpathSync(current) : current;
  return suffix.length > 0 ? resolve(realBase, ...suffix) : realBase;
}

/**
 * Path traversal guard shared by the filesystem-touching tools.
 *
 * `resolveWithinRoot` canonicalizes (via `realpath`) both the allowed root
 * and the candidate path, then guarantees the result lives inside the real
 * root. Symlinks that point outside the root are rejected, `..` segments
 * can never escape, and not-yet-existing targets (new report files) are
 * judged by their nearest existing ancestor. The returned path is the
 * canonical one — callers should perform their I/O on it, not on the raw
 * candidate.
 */
export function resolveWithinRoot(allowedRoot: string, candidate: string): string {
  if (!allowedRoot || allowedRoot.trim() === '') {
    throw new Error('path guard: allowedRoot must be a non-empty path');
  }
  if (!candidate || candidate.trim() === '') {
    throw new Error('path guard: candidate path must be a non-empty string');
  }
  const root = canonicalize(allowedRoot);
  const resolved = canonicalize(isAbsolute(candidate) ? candidate : resolve(root, candidate));
  const rel = relative(root, resolved);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Path "${candidate}" escapes the allowed root "${root}"`);
  }
  return resolved;
}
