import { error, log } from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// Production launch guard. `pnpm build:prod` runs this before building and
// fails if any launch placeholder remains in the shipped site sources or if
// pricing is not confirmed. Scope is deliberately narrow (the six launch
// text files + pricing.json): tests simulate replacements in memory and docs
// mention placeholders as instructions, so neither may trip the guard.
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
const PRICING_FILE = 'apps/web/src/config/pricing.json';
const REQUIRED_WHEN_CONFIRMED = [
  'fxRateEgpPerUsd',
  'extraPagePriceUsd',
  'extraLanguagePriceUsd',
  'rushMultiplier',
  'services.landing.basePriceUsd',
  'services.business.basePriceUsd',
  'services.store.basePriceUsd',
];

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

function valueAtPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

function lineForPath(lines, path) {
  const parts = path.split('.');
  const key = parts[parts.length - 1];
  const parent = parts.length === 3 ? parts[1] : null;
  const index = lines.findIndex(
    (l) => l.includes(`"${key}"`) && (parent === null || l.includes(`"${parent}"`)),
  );
  return index >= 0 ? index + 1 : 0;
}

function checkPricing(root) {
  const lines = readLines(root, PRICING_FILE);
  if (lines === null) return;
  let cfg;
  try {
    cfg = JSON.parse(lines.join('\n'));
  } catch {
    findings.push(`${PRICING_FILE}: not valid JSON`);
    return;
  }
  const statusLine = lines.findIndex((l) => l.includes('"status"')) + 1;
  const at = statusLine > 0 ? `${PRICING_FILE}:${statusLine}` : PRICING_FILE;
  if (cfg.status !== 'confirmed') {
    findings.push(`${at}: status is "${String(cfg.status)}" (production requires "confirmed")`);
  }
  // Each required amount is its own finding (with its pricing.json line), so
  // the counter matches the 7 fields that must be filled before launch,
  // whether the config is still unconfirmed or half-filled confirmed.
  for (const path of REQUIRED_WHEN_CONFIRMED) {
    const value = valueAtPath(cfg, path);
    if (value === null || value === undefined) {
      const line = lineForPath(lines, path);
      const where = line > 0 ? `${PRICING_FILE}:${line}` : PRICING_FILE;
      findings.push(`${where}: ${path} is null/missing (required when status is "confirmed")`);
    }
  }
}

const root = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');

checkTextFiles(root);
checkPricing(root);

if (findings.length > 0) {
  error(`Launch guard BLOCKED the production build (${findings.length} finding(s)):`);
  for (const finding of findings) error(`- ${finding}`);
  error('Replace every placeholder above (and confirm pricing), then re-run: pnpm build:prod');
  process.exitCode = 1;
} else {
  log('Launch guard OK: no launch placeholders remain and pricing is confirmed.');
}
