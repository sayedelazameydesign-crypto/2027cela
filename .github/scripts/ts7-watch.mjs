/**
 * TS 7 unblock probe for the `ts7-watch` scheduled workflow.
 *
 * Answers one question: does the latest STABLE `typescript-eslint` peer range
 * already allow the latest STABLE `typescript`? Background: typescript-eslint
 * shipped formal TS 7.1 support in 8.79.0 (2026-12-28, typescript-eslint#13457)
 * but still requires TS 6 to be installed alongside it (#13496 -> #13497).
 * When a stable release lifts that constraint, this probe says "unblocked" and
 * the workflow opens a `ts7-watch` issue so the repo-wide 6 -> 7 upgrade PR is
 * filed promptly (the codebase already typechecks under TS 7.1.2).
 *
 * Dependency-free on purpose: a direct npm-registry fetch plus a minimal
 * semver-satisfies check, so the scheduled job needs no `pnpm install`.
 *
 * Exits 0 when the probe produced a verdict, 1 only on hard failures
 * (registry unreachable, malformed data) so a broken probe shows up red
 * instead of silently passing.
 *
 * For local testing without network expectations, set TSESLINT_VERSION,
 * TSESLINT_PEER_RANGE and TS_LATEST to simulate a registry state.
 */

import { readFileSync, writeFileSync } from 'node:fs';

const REGISTRY = 'https://registry.npmjs.org';

const PACKAGE_ROOT = new URL('../../package.json', import.meta.url);

/** Minimal version parse: "7.1.2" -> [7, 1, 2]; prerelease is compared as "unstable". */
function parseVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(value).trim());
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ?? '',
  };
}

function compareNumeric(a, b) {
  if (a !== b) return a < b ? -1 : 1;
  return 0;
}

/** Semver precedence for two parsed versions (prereleases sort before releases). */
function compareVersions(a, b) {
  const numeric =
    compareNumeric(a.major, b.major) ||
    compareNumeric(a.minor, b.minor) ||
    compareNumeric(a.patch, b.patch);
  if (numeric !== 0) return numeric;
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === '') return 1;
  if (b.prerelease === '') return -1;
  return a.prerelease < b.prerelease ? -1 : a.prerelease > b.prerelease ? 1 : 0;
}

/**
 * Evaluate one comparator ("^", "~", ">=", "<=", ">", "<", "=" or bare exact)
 * against a target parsed version, with npm-style X-range semantics for
 * partial versions ("^7", "7.x", "~7.1"). Deliberately conservative: a
 * comparator bound to a prerelease never satisfies a stable target, and
 * plain ">7" is kept as ">7.0.0" rather than npm's ">=8.0.0" inflation
 * (peer ranges practically never use that form).
 */
function satisfiesComparator(target, op, bound) {
  const { major, minor, patch, prerelease } = bound;
  const minorWild = minor === 'x' || minor === null;
  const patchWild = patch === 'x' || patch === null;
  const numericMinor = minorWild ? 0 : minor;
  const numericPatch = patchWild ? 0 : patch;
  const numericBound = { major, minor: numericMinor, patch: numericPatch, prerelease: '' };
  if (prerelease !== '') {
    return target.prerelease === prerelease && compareVersions(target, numericBound) === 0;
  }
  if (target.prerelease !== '') return false;
  switch (op) {
    case '>':
      return compareVersions(target, numericBound) > 0;
    case '>=':
      return compareVersions(target, numericBound) >= 0;
    case '<':
      return compareVersions(target, numericBound) < 0;
    case '<=':
      return compareVersions(target, numericBound) <= 0;
    case '=':
    case '':
      return minorWild
        ? target.major === major
        : target.major === major &&
            target.minor === numericMinor &&
            (patchWild || target.patch >= numericPatch);
    case '^':
      if (minorWild || major !== 0)
        return target.major === major && compareVersions(target, numericBound) >= 0;
      return (
        target.major === major &&
        target.minor === numericMinor &&
        compareVersions(target, numericBound) >= 0
      );
    case '~':
      return minorWild
        ? target.major === major
        : target.major === major &&
            target.minor === numericMinor &&
            (patchWild || compareVersions(target, numericBound) >= 0);
    default:
      return false;
  }
}

const COMPARATOR =
  /^(>=|<=|>|<|\^|~|=)?\s*v?(\d+|x|X|\*)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-([0-9A-Za-z.-]+))?$/;

function wildcardOrNumber(value) {
  if (value === undefined) return null; // absent -> wildcard from the right
  if (/^\d+$/.test(value)) return Number(value);
  return 'x'; // x / X / * wildcards
}

/** Does `range` (a single ">=4.8.4 <6.1.0" group, no "||") satisfy the target? */
function satisfiesGroup(target, group) {
  const comparators = group.trim().split(/\s+/).filter(Boolean);
  if (comparators.length === 0) return false;
  return comparators.every((raw) => {
    const match = COMPARATOR.exec(raw);
    if (!match) return false;
    const [, op = '', majorRaw, minorRaw, patchRaw, prerelease] = match;
    if (!majorRaw) return false;
    // A wildcard major ("x", "*") means "any version" on its own.
    if (majorRaw === 'x' || majorRaw === 'X' || majorRaw === '*') return true;
    const major = Number(majorRaw);
    const minor = wildcardOrNumber(minorRaw);
    const patch = wildcardOrNumber(patchRaw);
    return satisfiesComparator(target, op ?? '', {
      major,
      minor,
      patch,
      prerelease: prerelease ?? '',
    });
  });
}

/** Does a full range ("a || b") satisfy the target? Missing/wildcard ranges allow everything. */
export function satisfies(range, version) {
  const target = parseVersion(version);
  if (!target) return false;
  const normalized = String(range ?? '*').trim();
  if (normalized === '' || normalized === '*' || normalized === 'x' || normalized === 'latest')
    return true;
  return normalized.split('||').some((group) => satisfiesGroup(target, group));
}

async function fetchLatestPackage(name) {
  const response = await fetch(`${REGISTRY}/${name}/latest`, {
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`registry returned ${response.status} for ${name}`);
  return await response.json();
}

async function main() {
  const pkg = JSON.parse(readFileSync(PACKAGE_ROOT, 'utf8'));

  // Env overrides exist so the detection logic can be exercised locally
  // against a simulated registry state.
  const latest = await fetchLatestPackage('typescript-eslint');
  const tsLatestDoc = await fetchLatestPackage('typescript');
  const tseslintLatest = process.env.TSESLINT_VERSION ?? String(latest.version ?? '');
  const tseslintPeerRange =
    process.env.TSESLINT_PEER_RANGE ?? String(latest.peerDependencies?.typescript ?? '*');
  const tsLatest = process.env.TS_LATEST ?? String(tsLatestDoc.version ?? '');

  const tseslintParsed = parseVersion(tseslintLatest);
  const tsParsed = parseVersion(tsLatest);
  if (!tseslintParsed || !tsParsed) {
    throw new Error(
      `malformed registry data: typescript-eslint=${tseslintLatest} typescript=${tsLatest}`,
    );
  }

  const repoTseslintPin = String(pkg.devDependencies?.['typescript-eslint'] ?? '');
  const repoTypescriptPin = String(pkg.devDependencies?.typescript ?? '');
  const repoTypescriptMajor =
    parseVersion(repoTypescriptPin.replace(/^[\^~>=<\s]+/, ''))?.major ?? 0;

  // The unblock signal: the latest stable typescript-eslint accepts the
  // latest stable TypeScript, while the repo is still pinned to TS 6.
  const ts7Allowed = satisfies(tseslintPeerRange, tsLatest);
  const shouldNotify = ts7Allowed && repoTypescriptMajor < 7;
  const reason = ts7Allowed
    ? repoTypescriptMajor < 7
      ? `typescript-eslint ${tseslintLatest} accepts typescript ${tsLatest}; repo is pinned at ${repoTypescriptPin} — upgrade unblocked`
      : `typescript-eslint ${tseslintLatest} accepts typescript ${tsLatest}; repo already on TS ${repoTypescriptMajor} — nothing to do`
    : `typescript-eslint ${tseslintLatest} peer range "${tseslintPeerRange}" still excludes typescript ${tsLatest} (see typescript-eslint#13496/#13497)`;

  const verdict = {
    checkedAt: new Date().toISOString(),
    tsLatest,
    tseslintLatest,
    tseslintPeerRange,
    repoTseslintPin,
    repoTypescriptPin,
    ts7Allowed,
    shouldNotify,
    reason,
  };

  const outIndex = process.argv.indexOf('--out');
  if (outIndex !== -1 && process.argv[outIndex + 1]) {
    writeFileSync(process.argv[outIndex + 1], `${JSON.stringify(verdict, null, 2)}\n`);
  }
  console.log(JSON.stringify(verdict, null, 2));
}

main().catch((error) => {
  console.error(
    `ts7-watch probe failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
