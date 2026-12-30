import { isAbsolute, relative, resolve, sep } from 'node:path';

/**
 * Path traversal guard shared by the filesystem-touching tools.
 *
 * `resolveWithinRoot` turns a configured allowed root plus a user-supplied
 * candidate path into an absolute path that is guaranteed to live inside the
 * root. Absolute candidates are accepted only when they already sit inside
 * the root; relative candidates are resolved against the root itself, so
 * `../` segments can never escape it. Symlinks are not resolved — callers
 * that need that level of assurance should pass a canonical root.
 */
export function resolveWithinRoot(allowedRoot: string, candidate: string): string {
  if (!allowedRoot || allowedRoot.trim() === '') {
    throw new Error('path guard: allowedRoot must be a non-empty path');
  }
  if (!candidate || candidate.trim() === '') {
    throw new Error('path guard: candidate path must be a non-empty string');
  }
  const root = resolve(allowedRoot);
  const resolved = isAbsolute(candidate) ? resolve(candidate) : resolve(root, candidate);
  const rel = relative(root, resolved);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`Path "${candidate}" escapes the allowed root "${root}"`);
  }
  return resolved;
}
