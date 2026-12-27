import { z } from '@repo/shared';
import pricingJson from '../config/pricing.json';

export const SERVICE_IDS = ['landing', 'business', 'store'] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];

const nullableAmount = z.number().nonnegative().nullable();

/**
 * Pricing rules live in config/pricing.json, not in code.
 * While status is "unconfirmed" the calculator shows no amounts and
 * CSV/sending stay disabled. Switching to "confirmed" requires every
 * amount to be set; the schema rejects a half-filled confirmed config.
 */
export const pricingSchema = z
  .object({
    status: z.enum(['unconfirmed', 'confirmed']),
    fxRateEgpPerUsd: z.number().positive().nullable(),
    maxPages: z.number().int().positive(),
    includedPages: z.number().int().nonnegative(),
    services: z.object({
      landing: z.object({ basePriceUsd: nullableAmount }),
      business: z.object({ basePriceUsd: nullableAmount }),
      store: z.object({ basePriceUsd: nullableAmount }),
    }),
    extraPagePriceUsd: nullableAmount,
    extraLanguagePriceUsd: nullableAmount,
    rushMultiplier: z.number().min(1).nullable(),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.status !== 'confirmed') return;
    const required: [string, unknown][] = [
      ['services.landing.basePriceUsd', cfg.services.landing.basePriceUsd],
      ['services.business.basePriceUsd', cfg.services.business.basePriceUsd],
      ['services.store.basePriceUsd', cfg.services.store.basePriceUsd],
      ['extraPagePriceUsd', cfg.extraPagePriceUsd],
      ['extraLanguagePriceUsd', cfg.extraLanguagePriceUsd],
      ['rushMultiplier', cfg.rushMultiplier],
      ['fxRateEgpPerUsd', cfg.fxRateEgpPerUsd],
    ];
    for (const [path, value] of required) {
      if (value === null || value === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: path.split('.'),
          message: `${path} is required when status is "confirmed"`,
        });
      }
    }
  });

export type PricingConfig = z.infer<typeof pricingSchema>;

export interface Selection {
  service: ServiceId;
  pages: number;
  languages: 1 | 2;
  rush: boolean;
}

export interface PriceLine {
  key: 'base' | 'extraPages' | 'extraLanguage' | 'rush';
  quantity: number;
  amountUsd: number;
}

export type QuoteResult =
  | { status: 'unconfirmed' }
  | { status: 'ok'; lines: PriceLine[]; totalUsd: number; totalEgp: number | null };

export class InvalidSelectionError extends Error {}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function validateSelection(cfg: PricingConfig, sel: Selection): void {
  if (!SERVICE_IDS.includes(sel.service)) {
    throw new InvalidSelectionError(`unknown service "${String(sel.service)}"`);
  }
  if (!Number.isInteger(sel.pages) || sel.pages < 1 || sel.pages > cfg.maxPages) {
    throw new InvalidSelectionError(`pages must be an integer from 1 to ${cfg.maxPages}`);
  }
  if (sel.languages !== 1 && sel.languages !== 2) {
    throw new InvalidSelectionError('languages must be 1 or 2');
  }
}

/** Pure: same config + selection always gives the same quote. */
export function computeQuote(cfg: PricingConfig, sel: Selection): QuoteResult {
  validateSelection(cfg, sel);
  if (cfg.status !== 'confirmed') return { status: 'unconfirmed' };

  const base = cfg.services[sel.service].basePriceUsd;
  const pageUnit = cfg.extraPagePriceUsd;
  const langUnit = cfg.extraLanguagePriceUsd;
  const rushMul = cfg.rushMultiplier;
  if (base === null || pageUnit === null || langUnit === null || rushMul === null) {
    return { status: 'unconfirmed' };
  }

  const lines: PriceLine[] = [{ key: 'base', quantity: 1, amountUsd: round2(base) }];
  const extraPages = Math.max(0, sel.pages - cfg.includedPages);
  if (extraPages > 0) {
    lines.push({
      key: 'extraPages',
      quantity: extraPages,
      amountUsd: round2(extraPages * pageUnit),
    });
  }
  if (sel.languages === 2) {
    lines.push({ key: 'extraLanguage', quantity: 1, amountUsd: round2(langUnit) });
  }
  const subtotal = lines.reduce((sum, l) => sum + l.amountUsd, 0);
  if (sel.rush) {
    lines.push({ key: 'rush', quantity: 1, amountUsd: round2(subtotal * (rushMul - 1)) });
  }

  const totalUsd = round2(lines.reduce((sum, l) => sum + l.amountUsd, 0));
  const totalEgp = cfg.fxRateEgpPerUsd === null ? null : round2(totalUsd * cfg.fxRateEgpPerUsd);
  return { status: 'ok', lines, totalUsd, totalEgp };
}

export const pricing: PricingConfig = pricingSchema.parse(pricingJson);
