import { error, log } from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { extractPdfLinks, extractPdfText } from './lib/pdf-text.mjs';

// Production launch guard. `pnpm build:prod` runs this before building and
// fails if any launch placeholder remains in the shipped site sources.
// Scope is deliberately narrow (the six launch text files plus the single
// site config): tests simulate replacements in memory and docs mention
// placeholders as instructions, so neither may trip the guard. The static
// HTML/public files are templates whose __TOKEN__ placeholders are resolved
// from apps/web/site.config.json during the Vite build; this guard verifies
// that config and rejects literal origin/contact values (or unknown tokens)
// leaking back into those templates. Garment-printing orders publish no
// prices, minimum quantities, or timelines — those are confirmed per order —
// while the merged digital pages (color separation and shop) carry fixed USD
// prices for digital files only; there is no pricing config for this guard
// to verify either way.
// Usage: node scripts/check-launch-ready.mjs [rootDir]  (rootDir defaults to
// the repository root; the optional arg exists for fixture verification).

const TEXT_FILES = [
  'apps/web/index.html',
  'apps/web/ar/index.html',
  'apps/web/privacy.html',
  'apps/web/ar/privacy.html',
  'apps/web/terms.html',
  'apps/web/ar/terms.html',
  'apps/web/custom-t-shirt-printing.html',
  'apps/web/ar/custom-t-shirt-printing.html',
  'apps/web/screen-printing.html',
  'apps/web/ar/screen-printing.html',
  'apps/web/graphic-design.html',
  'apps/web/ar/graphic-design.html',
  'apps/web/garment-design.html',
  'apps/web/ar/garment-design.html',
  'apps/web/color-separation.html',
  'apps/web/ar/color-separation.html',
  'apps/web/shop.html',
  'apps/web/ar/shop.html',
  'apps/web/printing-guide.html',
  'apps/web/ar/printing-guide.html',
  'apps/web/404.html',
  // Shared page chrome, injected into every page at build time.
  'apps/web/partials/header.en.html',
  'apps/web/partials/header.ar.html',
  'apps/web/partials/footer.en.html',
  'apps/web/partials/footer.ar.html',
  'apps/web/partials/float.en.html',
  'apps/web/partials/float.ar.html',
  'apps/web/public/robots.txt',
  'apps/web/public/sitemap.xml',
  'apps/web/public/llms.txt',
];

const SITE_CONFIG_REL = 'apps/web/site.config.json';
const ALLOWED_TOKENS = new Set([
  '__SITE_ORIGIN__',
  // Resolved from the build clock at build time (see vite.config.ts).
  '__BUILD_YEAR__',
  '__CONTACT_EMAIL__',
  '__WHATSAPP_NUMBER__',
  '__WHATSAPP_DISPLAY__',
  '__WHATSAPP_URL__',
  // Quote form endpoint + its CSP origin (see apps/web/vite.config.ts).
  '__QUOTE_ENDPOINT__',
  '__QUOTE_CSP_ORIGIN__',
  // Locale-aware chrome tokens (see apps/web/src/lib/layout.ts).
  '__ROOT__',
  '__HOME__',
  '__LANG_HREF__',
]);

// Build-time markers resolved during the Vite build (see apps/web/vite.config.ts).
const ALLOWED_MARKERS = [
  '<!--include:header-->',
  '<!--include:float-->',
  '<!--include:footer-->',
  '<!--include:schema-->',
  '<!--include:catalog-->',
  // The visible shop cards and separation price cards are rendered from the
  // shared catalog (apps/web/src/lib/render.ts).
  '<!--include:products-->',
  '<!--include:prices-->',
  '<!--ORG_JSONLD-->',
];

// Pre-filled WhatsApp order messages are generated from the shared catalog
// (apps/web/src/lib/catalog.ts), so each product id becomes one token.
const ORDER_TOKEN = /^__ORDER_MSG_[A-Z0-9_]+__$/;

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

function checkSiteConfig(root) {
  const full = join(root, SITE_CONFIG_REL);
  if (!existsSync(full)) {
    findings.push(`${SITE_CONFIG_REL}: missing required site config`);
    return null;
  }

  let config;
  try {
    config = JSON.parse(readFileSync(full, 'utf8'));
  } catch (err) {
    findings.push(
      `${SITE_CONFIG_REL}: invalid JSON (${err instanceof Error ? err.message : String(err)})`,
    );
    return null;
  }

  if (!/^https:\/\/[^/]+$/.test(config.origin ?? '')) {
    findings.push(`${SITE_CONFIG_REL}: origin must be an https origin without a path`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.email ?? '')) {
    findings.push(`${SITE_CONFIG_REL}: email must be a valid public contact email`);
  }
  if (!/^\d{7,15}$/.test(config.whatsappNumber ?? '')) {
    findings.push(
      `${SITE_CONFIG_REL}: whatsappNumber must be digits only with country code (7-15 digits)`,
    );
  }
  if (!config.whatsappDisplay || /__[A-Z0-9_]+__/.test(String(config.whatsappDisplay))) {
    findings.push(`${SITE_CONFIG_REL}: whatsappDisplay must be a non-empty display value`);
  }
  return config;
}

function checkTextFiles(root, config) {
  const literals = config
    ? [
        [config.origin, 'literal origin'],
        [config.email, 'literal contact email'],
        [config.whatsappNumber, 'literal WhatsApp number'],
        [config.whatsappDisplay, 'literal WhatsApp display number'],
      ].filter(([literal]) => typeof literal === 'string' && literal !== '')
    : [];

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
      for (const match of line.matchAll(/__[A-Z0-9_]+__/g)) {
        if (!ALLOWED_TOKENS.has(match[0]) && !ORDER_TOKEN.test(match[0])) {
          findings.push(`${at}: unknown site config token ${match[0]}`);
        }
      }
      for (const match of line.matchAll(/<!--include:[a-z-]+-->/g)) {
        if (!ALLOWED_MARKERS.includes(match[0])) {
          findings.push(`${at}: unknown build marker ${match[0]}`);
        }
      }
      for (const [literal, label] of literals) {
        if (line.includes(literal)) {
          findings.push(`${at}: ${label} present; use the site.config.json token instead`);
        }
      }
      if (PRIVACY_FILES.has(rel) && /\[[^\]]+\]/.test(line)) {
        findings.push(`${at}: bracketed operator/contact placeholder still present`);
      }
    });
  }
}

/**
 * The downloadable guide. It used to ship as a one-line placeholder PDF that
 * said so in as many words, on a page that promises a four-page guide — so
 * the guard checks that the file is a real four-page PDF with the guide's
 * own content in it.
 *
 * There are two guides: the English one and the Arabic one. The Arabic file
 * stores its words as glyph ids, so it is checked through the text it draws
 * rather than by looking for its wording in the raw bytes.
 *
 * The links in a guide are checked as annotations, not as text: a guide whose
 * links only look like links in its body text has no links at all. Every
 * anchor of the guide source must be a clickable area in the finished PDF,
 * pointing at the page of the site it names, and no link may point anywhere
 * else.
 */
const GUIDES = [
  {
    pdf: 'apps/web/public/guide/printing-guide.pdf',
    source: 'apps/web/public/guide/guide-content.html',
    phrases: ['Free T-Shirt Printing Guide', 'Comparison Table'],
    links: ['/color-separation', '/shop'],
    minBytes: 10_000,
  },
  {
    pdf: 'apps/web/public/guide/printing-guide.ar.pdf',
    source: 'apps/web/public/guide/guide-content.ar.html',
    phrases: ['دليل طباعة التيشيرت المجاني', 'جدول المقارنة'],
    links: ['/ar/color-separation', '/ar/shop'],
    minBytes: 100_000,
  },
];

/** The links a guide source declares, in the order they appear. */
function sourceLinks(source) {
  return [...source.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1] ?? '');
}

function checkGuideAssets(root, config) {
  const origin = String(config?.origin ?? '').replace(/\/+$/, '');
  for (const guide of GUIDES) {
    const full = join(root, guide.pdf);
    if (!existsSync(full)) {
      findings.push(`${guide.pdf}: missing the downloadable guide`);
      continue;
    }
    const raw = readFileSync(full).toString('latin1');
    if (!raw.startsWith('%PDF-')) {
      findings.push(`${guide.pdf}: not a PDF file`);
      continue;
    }
    const pages = raw.match(/\/Type \/Page /g)?.length ?? 0;
    if (pages !== 4) {
      findings.push(`${guide.pdf}: expected a 4-page guide, found ${pages} page(s)`);
    }
    if (raw.toLowerCase().includes('placeholder')) {
      findings.push(`${guide.pdf}: still the placeholder file — run: pnpm guide:pdf`);
    }
    if (raw.length < guide.minBytes) {
      findings.push(`${guide.pdf}: too small to be the guide (${raw.length} bytes)`);
    }
    const text = extractPdfText(readFileSync(full));
    for (const phrase of guide.phrases) {
      if (!text.includes(phrase)) {
        findings.push(`${guide.pdf}: does not contain "${phrase}"`);
      }
    }

    // The links of the guide: every anchor of the source is a clickable area
    // of the PDF, and every clickable area opens a page of the site.
    const sourceFile = join(root, guide.source);
    if (!existsSync(sourceFile)) {
      findings.push(`${guide.source}: missing the guide source`);
      continue;
    }
    const declared = sourceLinks(readFileSync(sourceFile, 'utf8'));
    const links = extractPdfLinks(readFileSync(full));
    const opened = new Set(links.map((link) => link.uri));
    for (const href of declared) {
      if (!opened.has(`${origin}${href}`)) {
        findings.push(`${guide.pdf}: no clickable link to "${href}"`);
      }
    }
    for (const href of guide.links) {
      if (!declared.includes(href)) {
        findings.push(`${guide.source}: does not link to "${href}"`);
      }
    }
    for (const link of links) {
      if (!link.uri.startsWith(`${origin}/`)) {
        findings.push(`${guide.pdf}: a link points outside the site (${link.uri})`);
      }
      const [x0, y0, x1, y1] = link.rect;
      if (!(x1 > x0) || !(y1 > y0) || x0 < 0 || y0 < 0 || x1 > 595.28 || y1 > 841.89) {
        findings.push(`${guide.pdf}: a link sits outside the page (${link.rect.join(' ')})`);
      }
    }
  }
}

const root = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');

const siteConfig = checkSiteConfig(root);
checkTextFiles(root, siteConfig);
checkGuideAssets(root, siteConfig);

if (findings.length > 0) {
  error(`Launch guard BLOCKED the production build (${findings.length} finding(s)):`);
  for (const finding of findings) error(`- ${finding}`);
  error('Replace every placeholder above, then re-run: pnpm build:prod');
  process.exitCode = 1;
} else {
  log('Launch guard OK: no launch placeholders remain in the shipped site sources.');
}
