// Direction-2 static verification of the built site.
// - every JSON-LD block parses and carries an absolute @id on the launch origin
// - the expected schema types are present per route
// - the visible shop/separation pages and the generated llms.txt agree with
//   the catalog prices, and no garment price/minimum/timeline leaked
import { error, log } from 'node:console';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../apps/web/dist');
// The origin is read from the one place it is configured, so this check
// follows the launch origin instead of pinning a copy of it.
const ORIGIN = JSON.parse(
  readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '../apps/web/site.config.json'),
    'utf8',
  ),
).origin.replace(/\/+$/, '');
const problems = [];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith('.html')) out.push(full);
  }
  return out;
}

const pages = walk(DIST);
let blocks = 0;
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let parsed;
    try {
      parsed = JSON.parse(match[1]);
    } catch (err) {
      problems.push(`${file}: JSON-LD parse error: ${err.message}`);
      continue;
    }
    blocks += 1;
    const id = String(parsed['@id'] ?? '');
    // The homepages' hand-written FAQPage carries no @id; every other block
    // must point at the launch origin.
    if (id && !id.startsWith(ORIGIN)) problems.push(`${file}: non-absolute @id ${id}`);
    if (id.includes('__')) problems.push(`${file}: unresolved token in @id ${id}`);
  }
  for (const marker of [
    '<!--include:',
    '<!--ORG_JSONLD-->',
    '__SITE_ORIGIN__',
    '__WHATSAPP_URL__',
  ]) {
    if (html.includes(marker)) problems.push(`${file}: unresolved ${marker}`);
  }
}

const expected = {
  'shop.html': ['ItemList', 'BreadcrumbList'],
  'ar/shop.html': ['ItemList', 'BreadcrumbList'],
  'color-separation.html': ['Service', 'BreadcrumbList'],
  'ar/color-separation.html': ['Service', 'BreadcrumbList'],
  'custom-t-shirt-printing.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'ar/custom-t-shirt-printing.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'screen-printing.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'ar/screen-printing.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'graphic-design.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'ar/graphic-design.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'garment-design.html': ['Service', 'FAQPage', 'BreadcrumbList'],
  'ar/garment-design.html': ['Service', 'FAQPage', 'BreadcrumbList'],
};
for (const [rel, types] of Object.entries(expected)) {
  const html = readFileSync(join(DIST, rel), 'utf8');
  for (const type of types) {
    if (!html.includes(`"@type": "${type}"`)) problems.push(`${rel}: missing ${type}`);
  }
}

// The visible order messages carry the published price.
const shop = readFileSync(join(DIST, 'shop.html'), 'utf8');
const prices = [15, 15, 15, 15, 19, 15, 19, 9, 39];
const messages = [...shop.matchAll(/wa\.me\/\d+\?text=([^"]+)"/g)].map((m) =>
  decodeURIComponent(m[1]),
);
const orderMessages = messages.filter((m) => m.startsWith('Hello, I would like to order'));
if (orderMessages.length !== 9)
  problems.push(`shop.html: expected 9 order messages, got ${orderMessages.length}`);
orderMessages.forEach((message, index) => {
  if (!message.includes(`($${prices[index]})`)) {
    problems.push(`shop.html: message ${index} does not carry $${prices[index]}: ${message}`);
  }
});

// Only the published fixed prices may appear anywhere on the sales pages.
const allowed = new Set(['9', '15', '19', '20', '25', '39']);
for (const rel of [
  'shop.html',
  'ar/shop.html',
  'color-separation.html',
  'ar/color-separation.html',
  'custom-t-shirt-printing.html',
  'ar/custom-t-shirt-printing.html',
  'graphic-design.html',
  'ar/graphic-design.html',
  'garment-design.html',
  'ar/garment-design.html',
]) {
  const text = readFileSync(join(DIST, rel), 'utf8')
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const [, price] of text.matchAll(/\$(\d+)/g)) {
    if (!allowed.has(price)) problems.push(`${rel}: unexpected published price $${price}`);
  }
  if (/minimum quantity of \d+/i.test(text))
    problems.push(`${rel}: garment minimum quantity leaked`);
  if (/\b\d+\s*(?:pieces|units|pcs)\b/i.test(text))
    problems.push(`${rel}: garment quantity leaked`);
  if (/\b\d+\s*(?:business|working)?\s*days?\b/i.test(text))
    problems.push(`${rel}: production timeline leaked`);
}

// llms.txt agrees with the visible catalog.
const llms = readFileSync(join(DIST, 'llms.txt'), 'utf8');
for (const price of [...llms.matchAll(/\$(\d+)/g)].map((m) => m[1])) {
  if (!allowed.has(price)) problems.push(`llms.txt: unexpected published price $${price}`);
}
if (!llms.includes('What a buyer receives with every item')) {
  problems.push('llms.txt: missing the "what you receive" summary');
}

// The "what you receive" rows are rendered on every card in both languages.
for (const [rel, heading, cards] of [
  ['shop.html', 'What you receive', 9],
  ['ar/shop.html', 'ما الذي تستلمه', 9],
  ['color-separation.html', 'What you receive', 4],
  ['ar/color-separation.html', 'ما الذي تستلمه', 4],
]) {
  const html = readFileSync(join(DIST, rel), 'utf8');
  const count = html.split(heading).length - 1;
  if (count !== cards) problems.push(`${rel}: ${count} "${heading}" blocks, expected ${cards}`);
}

log(`checked ${pages.length} pages, ${blocks} JSON-LD blocks`);
if (problems.length) {
  error(`FAILED (${problems.length}):`);
  for (const problem of problems) error(`- ${problem}`);
  process.exitCode = 1;
} else {
  log('OK: schema, catalog parity, prices, and pre-order specs all agree.');
}
