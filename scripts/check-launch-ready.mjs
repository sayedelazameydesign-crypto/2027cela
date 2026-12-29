import { error, log } from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// Production launch guard. `pnpm build:prod` runs this before building and
// fails if any launch placeholder remains in the shipped site sources.
// Scope is deliberately narrow (the six launch text files): tests simulate
// replacements in memory and docs mention placeholders as instructions, so
// neither may trip the guard. The garment-printing site publishes no prices,
// minimum quantities, or timelines — those are confirmed per order — so
// there is no pricing config for this guard to verify anymore.
// Usage: node scripts/check-launch-ready.mjs [rootDir]  (rootDir defaults to
// the repository root; the optional arg exists for fixture verification).

const TEXT_FILES = [
  'apps/web/index.html',
  'apps/web/ar/index.html',
  'apps/web/privacy.html',
  'apps/web/ar/privacy.html',
  'apps/web/public/robots.txt',
  'apps/web/public/sitemap.xml',
];

const PRIVACY_FILES = new Set(['apps/web/privacy.html', 'apps/web/ar/privacy.html']);

const findings = [];

function readLines(root, rel) {
  const full = join(root, rel);
  if (!existsSync(full)) {
    findings.push(`${rel}: missing required launch file`);
    return null;
  }
  return readFileSync(full, 'utf8').split('\n');
}

function checkTextFiles(root) {
  for (const rel of TEXT_FILES) {
    const lines = readLines(root, rel);
    if (lines === null) continue;
    lines.forEach((line, index) => {
      const at = `${rel}:${index + 1}`;
      if (line.includes('YOUR-DOMAIN')) {
        findings.push(`${at}: YOUR-DOMAIN placeholder still present`);
      }
      if (/\b(TODO|FIXME)\b/.test(line)) {
        findings.push(`${at}: unresolved TODO/FIXME marker`);
      }
      if (PRIVACY_FILES.has(rel) && /\[[^\]]+\]/.test(line)) {
        findings.push(`${at}: bracketed operator/contact placeholder still present`);
      }
    });
  }
}

const root = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');

checkTextFiles(root);

if (findings.length > 0) {
  error(`Launch guard BLOCKED the production build (${findings.length} finding(s)):`);
  for (const finding of findings) error(`- ${finding}`);
  error('Replace every placeholder above, then re-run: pnpm build:prod');
  process.exitCode = 1;
} else {
  log('Launch guard OK: no launch placeholders remain in the shipped site sources.');
}
