import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  computeQuote,
  pricingSchema,
  type PricingConfig,
  type QuoteResult,
} from '../../apps/web/src/lib/pricing';
import { quoteToCsvRows, toCsv } from '../../apps/web/src/lib/quote';
import { mailtoUrl, whatsappUrl } from '../../apps/web/src/lib/whatsapp';
import { validateLead } from '../../apps/web/src/lib/lead';
import pricingJson from '../../apps/web/src/config/pricing.json';

/**
 * Launch verification. The shipped pricing.json is now "confirmed" with real
 * amounts, and the fixture below mirrors it while the whole quote -> CSV ->
 * WhatsApp chain is exercised end to end. The canonical / sitemap / robots
 * checks assert the launched origin directly (no placeholders remain), and
 * the privacy checks assert identical operator details in both languages.
 * Nothing here writes to disk.
 */

// Launch amounts mirror the shipped pricing.json (FX reviewed 2026-12-29).
const SAMPLE_AMOUNTS = {
  fxRateEgpPerUsd: 53.88,
  services: {
    landing: { basePriceUsd: 150 },
    business: { basePriceUsd: 300 },
    store: { basePriceUsd: 600 },
  },
  extraPagePriceUsd: 25,
  extraLanguagePriceUsd: 40,
  rushMultiplier: 1.5,
};

const confirmedRaw = { ...pricingJson, ...SAMPLE_AMOUNTS, status: 'confirmed' as const };
const confirmedCfg: PricingConfig = pricingSchema.parse(confirmedRaw);

const EXPECTED = (() => {
  const base = SAMPLE_AMOUNTS.services.business.basePriceUsd;
  const extraPages = 4 * SAMPLE_AMOUNTS.extraPagePriceUsd;
  const subtotal = base + extraPages + SAMPLE_AMOUNTS.extraLanguagePriceUsd;
  const totalUsd = subtotal + subtotal * (SAMPLE_AMOUNTS.rushMultiplier - 1);
  return { totalUsd, totalEgp: totalUsd * SAMPLE_AMOUNTS.fxRateEgpPerUsd };
})();

function dryRunQuote(): Extract<QuoteResult, { status: 'ok' }> {
  const result = computeQuote(confirmedCfg, {
    service: 'business',
    pages: confirmedCfg.includedPages + 4,
    languages: 2,
    rush: true,
  });
  if (result.status !== 'ok') throw new Error('confirmed fixture must produce a priced quote');
  return result;
}

describe('confirmed fixture (derived from the real pricing.json shape)', () => {
  it('parses as confirmed and refuses a half-filled confirmed config', () => {
    expect(confirmedCfg.status).toBe('confirmed');
    expect(pricingSchema.safeParse({ ...confirmedRaw, extraPagePriceUsd: null }).success).toBe(
      false,
    );
    expect(pricingSchema.safeParse({ ...confirmedRaw, fxRateEgpPerUsd: null }).success).toBe(false);
  });

  it('ships a complete confirmed pricing.json with no null amounts', () => {
    const shipped = pricingSchema.parse(pricingJson);
    expect(shipped.status).toBe('confirmed');
    expect(shipped.fxRateEgpPerUsd).toBe(53.88);
    const quote = computeQuote(shipped, {
      service: 'business',
      pages: 1,
      languages: 1,
      rush: false,
    });
    expect(quote.status).toBe('ok');
  });

  it('keeps the calculator pending while status is unconfirmed, even with amounts present', () => {
    const cfg = pricingSchema.parse({ ...confirmedRaw, status: 'unconfirmed' });
    const result = computeQuote(cfg, { service: 'business', pages: 3, languages: 2, rush: true });
    expect(result).toEqual({ status: 'unconfirmed' });
  });

  it('prices base + extra pages + second language + rush, with EGP conversion', () => {
    const quote = dryRunQuote();
    expect(quote.lines.map((l) => l.key)).toEqual(['base', 'extraPages', 'extraLanguage', 'rush']);
    expect(quote.totalUsd).toBe(EXPECTED.totalUsd);
    expect(quote.totalEgp).toBe(EXPECTED.totalEgp);
  });
});

const HEADERS = {
  item: 'Item',
  quantity: 'Qty',
  amount: 'Amount',
  totalUsd: 'Total USD',
  totalEgp: 'Total EGP',
};

describe('quote -> CSV chain', () => {
  it('exports every priced line plus USD and EGP totals', () => {
    const rows = quoteToCsvRows(dryRunQuote(), (line) => `label-${line.key}`, HEADERS);
    expect(rows).toHaveLength(1 + 4 + 2);
    const csv = toCsv(rows);
    expect(csv).toContain('label-base');
    expect(csv).toContain(`Total USD,,${EXPECTED.totalUsd}`);
    expect(csv).toContain(`Total EGP,,${EXPECTED.totalEgp}`);
  });

  it('neutralises spreadsheet formulas for =, +, -, @, tab and CR prefixes', () => {
    const csv = toCsv([['=2+5', '+2+5', '-2+5', '@SUM(A1)', '\t=cmd', '\r=cmd', 'plain']]);
    for (const fragment of ["'=2+5", "'+2+5", "'-2+5", "'@SUM(A1)", "'\t=cmd", "'\r=cmd"]) {
      expect(csv).toContain(fragment);
    }
    expect(csv).toContain('plain');
    for (const line of csv.split('\r\n')) {
      if (line === '') continue;
      expect(line.startsWith('=') || line.startsWith('+') || line.startsWith('@')).toBe(false);
    }
  });
});

describe('quote -> contact chain (consent-gated, nothing auto-sent)', () => {
  it('builds a wa.me link carrying the quote total only with consent', () => {
    const quote = dryRunQuote();
    const text = `Quote request: total USD ${quote.totalUsd}`;
    expect(whatsappUrl('+20 100-123-4567', text, true)).toBe(
      `https://wa.me/201001234567?text=${encodeURIComponent(text)}`,
    );
    expect(whatsappUrl('+20 100-123-4567', text, false)).toBeNull();
    expect(whatsappUrl('123', text, true)).toBeNull();
  });

  it('builds a mailto fallback and accepts a valid lead', () => {
    const mail = mailtoUrl('owner@example.com', 'Quote request', 'Hello', true);
    expect(mail?.startsWith('mailto:owner@example.com?subject=')).toBe(true);
    expect(mailtoUrl('owner@example.com', 's', 'b', false)).toBeNull();
    const lead = validateLead({
      name: 'Dry Run',
      contact: '+20 100 123 4567',
      message: 'Please quote my shop.',
    });
    expect(lead.ok).toBe(true);
  });
});

const SITE_FILES = [
  'apps/web/index.html',
  'apps/web/ar/index.html',
  'apps/web/privacy.html',
  'apps/web/ar/privacy.html',
  'apps/web/public/robots.txt',
  'apps/web/public/sitemap.xml',
] as const;

const PAGES: { file: string; path: string }[] = [
  { file: 'apps/web/index.html', path: '/' },
  { file: 'apps/web/ar/index.html', path: '/ar/' },
  { file: 'apps/web/privacy.html', path: '/privacy.html' },
  { file: 'apps/web/ar/privacy.html', path: '/ar/privacy.html' },
];

const LAUNCH_ORIGIN = 'https://2027cela.pages.dev';
const OPERATOR_EMAIL = 'sayedelazameydesign@gmail.com';
const OPERATOR_WHATSAPP_DIGITS = '201126212452';

function readSiteFile(file: string): string {
  return readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
}

function siteUrls(content: string): string[] {
  const withoutNamespaces = content
    .replaceAll('https://schema.org', '')
    .replaceAll('http://www.sitemaps.org/schemas/sitemap/0.9', '')
    .replaceAll('http://www.w3.org/1999/xhtml', '');
  return withoutNamespaces.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
}

describe('canonical / sitemap / robots consistency', () => {
  it('uses only the launched origin (plus the wa.me contact link) and no placeholder', () => {
    for (const file of SITE_FILES) {
      const content = readSiteFile(file);
      expect(content, file).not.toContain('YOUR-DOMAIN');
      for (const url of siteUrls(content)) {
        if (url.startsWith('https://wa.me/')) {
          expect(url, `${file}: ${url}`).toContain(`/${OPERATOR_WHATSAPP_DIGITS}`);
          continue;
        }
        expect(new URL(url).origin, `${file}: ${url}`).toBe(LAUNCH_ORIGIN);
      }
    }
  });

  it('keeps canonicals matching sitemap locs, with hreflang and robots on the same origin', () => {
    const contents = new Map<string, string>(SITE_FILES.map((f) => [f, readSiteFile(f)]));

    const canonicals = PAGES.map(({ file, path }) => {
      const match = (contents.get(file) ?? '').match(/rel="canonical" href="([^"]+)"/);
      expect(match, file).not.toBeNull();
      return { path, href: match?.[1] ?? '' };
    });
    for (const { path, href } of canonicals) {
      expect(href).toBe(`${LAUNCH_ORIGIN}${path}`);
    }

    const canonicalSet = new Set(canonicals.map((c) => c.href));
    const sitemap = contents.get('apps/web/public/sitemap.xml') ?? '';
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
    expect([...locs].sort()).toEqual([...canonicalSet].sort());

    const alternates = [
      ...sitemap.matchAll(/rel="alternate" hreflang="(?:en|ar)" href="([^"]+)"/g),
    ].map((m) => m[1] ?? '');
    expect(alternates.length).toBeGreaterThan(0);
    for (const href of alternates) {
      expect(canonicalSet.has(href)).toBe(true);
    }

    const robots = contents.get('apps/web/public/robots.txt') ?? '';
    expect(robots.match(/Sitemap:\s*(\S+)/)?.[1]).toBe(`${LAUNCH_ORIGIN}/sitemap.xml`);
  });

  it('lists the same operator contact in both privacy pages, with no bracketed placeholder', () => {
    const en = readSiteFile('apps/web/privacy.html');
    const ar = readSiteFile('apps/web/ar/privacy.html');
    for (const [name, content] of [
      ['en', en],
      ['ar', ar],
    ] as const) {
      expect(content, name).not.toMatch(/\[[^\]]+\]/);
      expect(content, name).toContain('2027cela');
      expect(content, name).toContain(OPERATOR_EMAIL);
      expect(content, name).toContain(`https://wa.me/${OPERATOR_WHATSAPP_DIGITS}`);
    }
    expect(en).toContain('Celia Print');
    expect(en).toContain('Cairo, Egypt');
    expect(ar).toContain('سيليا برنت');
    expect(ar).toContain('القاهرة، مصر');
  });
});

describe('Cloudflare Pages static config (public/_headers and _redirects)', () => {
  it('ships baseline security headers with no unsafe-inline/eval and immutable hashed assets', () => {
    const headers = readSiteFile('apps/web/public/_headers');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('Strict-Transport-Security:');
    expect(headers).toContain("Content-Security-Policy: default-src 'self'");
    expect(headers).not.toContain('unsafe-inline');
    expect(headers).not.toContain('unsafe-eval');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('max-age=31536000, immutable');
  });

  it('redirects only non-canonical aliases to the canonical paths, with no SPA fallback', () => {
    const redirects = readSiteFile('apps/web/public/_redirects');
    const lines = redirects
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
    expect(lines).toEqual([
      '/ar /ar/ 301',
      '/index.html / 301',
      '/ar/index.html /ar/ 301',
      '/privacy /privacy.html 301',
      '/ar/privacy /ar/privacy.html 301',
    ]);
    // Unknown paths must stay real 404s on this bilingual multi-page site.
    expect(redirects).not.toContain('/*');
    expect(redirects).not.toContain('200');
  });
});
