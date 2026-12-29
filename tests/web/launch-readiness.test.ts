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
 * Phase-2 launch dry run. A fully filled "confirmed" fixture is derived from
 * the real pricing.json shape in memory, so the shipped config stays
 * untouched (still an "unconfirmed" placeholder) while the whole
 * quote -> CSV -> WhatsApp chain is exercised end to end. The canonical /
 * sitemap / robots checks simulate replacing YOUR-DOMAIN with a real origin
 * and assert every URL stays consistent. Nothing here writes to disk.
 */

const SAMPLE_AMOUNTS = {
  fxRateEgpPerUsd: 48.5,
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

const PLACEHOLDER_ORIGIN = 'https://YOUR-DOMAIN';
const REAL_ORIGIN = 'https://example.com';

function readSiteFile(file: string): string {
  return readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
}

function placeholderUrls(content: string): string[] {
  return content.match(/https:\/\/YOUR-DOMAIN[^\s"'<>]*/g) ?? [];
}

describe('canonical / sitemap / robots consistency', () => {
  it('uses only the YOUR-DOMAIN placeholder origin for site URLs today', () => {
    for (const file of SITE_FILES) {
      const content = readSiteFile(file);
      expect(placeholderUrls(content).length, file).toBeGreaterThan(0);
      const withoutNamespaces = content
        .replaceAll('https://schema.org', '')
        .replaceAll('http://www.sitemaps.org/schemas/sitemap/0.9', '')
        .replaceAll('http://www.w3.org/1999/xhtml', '');
      const otherUrls = withoutNamespaces.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
      for (const url of otherUrls) {
        expect(url, `${file}: ${url}`).toContain('YOUR-DOMAIN');
      }
    }
  });

  it('stays on one origin after simulated replacement, with canonicals matching sitemap locs', () => {
    const replaced = new Map<string, string>();
    for (const file of SITE_FILES) {
      const original = readSiteFile(file);
      const content = original.split(PLACEHOLDER_ORIGIN).join(REAL_ORIGIN);
      expect(content, file).not.toContain('YOUR-DOMAIN');
      replaced.set(file, content);
      for (const url of placeholderUrls(original)) {
        const simulated = url.split(PLACEHOLDER_ORIGIN).join(REAL_ORIGIN);
        expect(new URL(simulated).origin).toBe(REAL_ORIGIN);
      }
    }

    const canonicals = PAGES.map(({ file, path }) => {
      const match = (replaced.get(file) ?? '').match(/rel="canonical" href="([^"]+)"/);
      expect(match, file).not.toBeNull();
      return { path, href: match?.[1] ?? '' };
    });
    for (const { path, href } of canonicals) {
      expect(href).toBe(`${REAL_ORIGIN}${path}`);
    }

    const canonicalSet = new Set(canonicals.map((c) => c.href));
    const sitemap = replaced.get('apps/web/public/sitemap.xml') ?? '';
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
    expect([...locs].sort()).toEqual([...canonicalSet].sort());

    const alternates = [
      ...sitemap.matchAll(/rel="alternate" hreflang="(?:en|ar)" href="([^"]+)"/g),
    ].map((m) => m[1] ?? '');
    expect(alternates.length).toBeGreaterThan(0);
    for (const href of alternates) {
      expect(canonicalSet.has(href)).toBe(true);
    }

    const robots = replaced.get('apps/web/public/robots.txt') ?? '';
    expect(robots.match(/Sitemap:\s*(\S+)/)?.[1]).toBe(`${REAL_ORIGIN}/sitemap.xml`);
  });
});
