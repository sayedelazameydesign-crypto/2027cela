// Launch-origin verification for the built site.
//
// The site's public origin lives in exactly one place — apps/web/site.config.json
// — and every canonical, hreflang alternate, sitemap entry, robots.txt sitemap
// line, JSON-LD @id, and llms.txt route is derived from it at build time. This
// script proves that on the built output: every absolute URL points at the
// configured origin, and no other origin survives anywhere in the build.
//
// Run it after `pnpm build:prod`:
//   node scripts/check-launch-origin.mjs
// It exits non-zero when the build is not single-origin, which is what a
// domain switch must guarantee before the site is deployed.

import { error, log } from 'node:console';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(root, 'apps/web/dist');
const config = JSON.parse(readFileSync(join(root, 'apps/web/site.config.json'), 'utf8'));
const ORIGIN = String(config.origin ?? '').replace(/\/+$/, '');

// Hosts that legitimately appear in a page: schema.org vocabulary, the
// WhatsApp contact link, the guide's mail-form endpoint, and the XML
// namespaces used by sitemap.xml.
const ALLOWED_HOSTS = new Set([
  'schema.org',
  'wa.me',
  'formbold.com',
  'www.sitemaps.org',
  'www.w3.org',
]);
// The quote form's submit endpoint (Supabase edge function). It is the only
// non-site origin the shipped build may call, and it is read from site.config.json.
if (config.quoteEndpoint) ALLOWED_HOSTS.add(new URL(config.quoteEndpoint).host);

const problems = [];

if (!/^https:\/\/[^/]+$/.test(ORIGIN)) {
  problems.push(
    `site.config.json: origin must be an https origin without a path (got "${ORIGIN}")`,
  );
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Every absolute URL in the file, with the host it points at. */
function urlsIn(text) {
  return [...text.matchAll(/https?:\/\/[^\s"'<>()\\`]+/g)].map((match) =>
    match[0].replace(/[.,;)]+$/, ''),
  );
}

const files = walk(DIST);
let checkedUrls = 0;

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const rel = file.slice(DIST.length + 1);
  for (const url of urlsIn(text)) {
    let host;
    try {
      host = new URL(url).host;
    } catch {
      problems.push(`${rel}: unparseable URL ${url}`);
      continue;
    }
    if (ALLOWED_HOSTS.has(host)) continue;
    checkedUrls += 1;
    if (host !== new URL(ORIGIN).host) {
      problems.push(`${rel}: points at ${host}, expected ${new URL(ORIGIN).host} — ${url}`);
    }
  }
}

// The sitemap must list every public route exactly once, on the launch origin.
const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
if (locs.length !== 20) problems.push(`sitemap.xml: expected 20 URLs, found ${locs.length}`);
for (const loc of locs) {
  if (!loc.startsWith(`${ORIGIN}/`)) problems.push(`sitemap.xml: ${loc} is not on ${ORIGIN}`);
}

// robots.txt must point at the sitemap on the same origin.
const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
const sitemapLine = robots.match(/^Sitemap:\s*(\S+)$/m)?.[1] ?? '';
if (sitemapLine !== `${ORIGIN}/sitemap.xml`) {
  problems.push(`robots.txt: sitemap line is "${sitemapLine}", expected "${ORIGIN}/sitemap.xml"`);
}

// llms.txt must advertise the same origin.
const llms = readFileSync(join(DIST, 'llms.txt'), 'utf8');
for (const match of llms.matchAll(/__SITE_ORIGIN__|https?:\/\/[^\s"'<>]+/g)) {
  const value = match[0];
  if (value.startsWith('http')) {
    const host = new URL(value).host;
    if (!ALLOWED_HOSTS.has(host) && host !== new URL(ORIGIN).host) {
      problems.push(`llms.txt: points at ${host}, expected ${new URL(ORIGIN).host}`);
    }
  }
}

// No other origin may survive anywhere in the build: a leftover preview
// origin is exactly how a site ends up serving duplicate content.
const foreign = files.filter((file) => {
  const text = readFileSync(file, 'utf8');
  const host = new URL(ORIGIN).host;
  return [...text.matchAll(/https?:\/\/([^\s"'<>()\\/`;]+)/g)].some(
    (m) => !ALLOWED_HOSTS.has(m[1]) && m[1] !== host,
  );
});
for (const file of foreign) {
  problems.push(`${file.slice(DIST.length + 1)}: contains a foreign origin`);
}

log(`origin: ${ORIGIN}`);
log(
  `checked ${files.length} built files, ${checkedUrls} absolute URLs, ${locs.length} sitemap URLs`,
);
if (problems.length) {
  error(`FAILED (${problems.length}):`);
  for (const problem of problems) error(`- ${problem}`);
  process.exitCode = 1;
} else {
  log('OK: the whole build points at one origin, and the sitemap and robots agree with it.');
}
