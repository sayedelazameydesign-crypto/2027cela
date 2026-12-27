import { describe, it, expect } from 'vitest';
import { computeQuote, pricingSchema, InvalidSelectionError, type PricingConfig } from './pricing';

const confirmed: PricingConfig = pricingSchema.parse({
  status: 'confirmed',
  fxRateEgpPerUsd: 50,
  maxPages: 20,
  includedPages: 1,
  services: {
    landing: { basePriceUsd: 100 },
    business: { basePriceUsd: 300 },
    store: { basePriceUsd: 600 },
  },
  extraPagePriceUsd: 20,
  extraLanguagePriceUsd: 50,
  rushMultiplier: 1.5,
});

const unconfirmed = pricingSchema.parse({
  status: 'unconfirmed',
  fxRateEgpPerUsd: null,
  maxPages: 20,
  includedPages: 1,
  services: {
    landing: { basePriceUsd: null },
    business: { basePriceUsd: null },
    store: { basePriceUsd: null },
  },
  extraPagePriceUsd: null,
  extraLanguagePriceUsd: null,
  rushMultiplier: null,
});

describe('computeQuote', () => {
  it('returns unconfirmed (no amounts) while prices are not published', () => {
    const r = computeQuote(unconfirmed, { service: 'landing', pages: 3, languages: 2, rush: true });
    expect(r).toEqual({ status: 'unconfirmed' });
  });

  it('computes base, extra pages, second language, and rush with EGP conversion', () => {
    const r = computeQuote(confirmed, { service: 'business', pages: 3, languages: 2, rush: false });
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.lines.map((l) => [l.key, l.amountUsd])).toEqual([
      ['base', 300],
      ['extraPages', 40],
      ['extraLanguage', 50],
    ]);
    expect(r.totalUsd).toBe(390);
    expect(r.totalEgp).toBe(19500);
  });

  it('applies rush multiplier on the subtotal', () => {
    const r = computeQuote(confirmed, { service: 'landing', pages: 1, languages: 1, rush: true });
    expect(r.status === 'ok' && r.totalUsd).toBe(150);
  });

  it('keeps EGP pending when no exchange rate is set', () => {
    const cfg = { ...confirmed, fxRateEgpPerUsd: null };
    const r = computeQuote(cfg, { service: 'store', pages: 1, languages: 1, rush: false });
    expect(r.status === 'ok' && r.totalEgp).toBeNull();
  });

  it('rejects out-of-range pages and unknown service', () => {
    expect(() =>
      computeQuote(confirmed, { service: 'landing', pages: 0, languages: 1, rush: false }),
    ).toThrow(InvalidSelectionError);
    expect(() =>
      computeQuote(confirmed, { service: 'landing', pages: 21, languages: 1, rush: false }),
    ).toThrow(InvalidSelectionError);
    expect(() =>
      computeQuote(confirmed, {
        service: 'nope' as never,
        pages: 1,
        languages: 1,
        rush: false,
      }),
    ).toThrow(InvalidSelectionError);
  });

  it('schema refuses a "confirmed" config with missing amounts', () => {
    const res = pricingSchema.safeParse({ ...unconfirmed, status: 'confirmed' });
    expect(res.success).toBe(false);
    if (res.success) return;
    const paths = res.error.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('extraPagePriceUsd');
    expect(paths).toContain('services.landing.basePriceUsd');
  });
});
