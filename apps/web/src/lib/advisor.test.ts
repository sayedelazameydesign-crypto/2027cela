import { describe, expect, it } from 'vitest';
import {
  MAX_SUGGESTIONS,
  TECHNIQUE_IDS,
  recommendTechniques,
  type AdvisorInput,
  type TechniqueId,
} from './advisor';

/**
 * The advisor is pure guidance: no prices, no minimum quantities, no
 * timelines. What is pinned here is the ranking behavior per quantity band,
 * the garment preferences, the i18n note keys, and determinism.
 */

const base: AdvisorInput = {
  garment: 'tshirt',
  quantity: '50',
  designStatus: 'ready',
};

describe('recommendTechniques', () => {
  it('ranks DTF/DTG first for small runs (setup-free techniques)', () => {
    expect(recommendTechniques({ ...base, quantity: '5' }).techniques).toEqual([
      'dtf',
      'dtg',
      'vinyl',
    ]);
    expect(recommendTechniques({ ...base, quantity: '9' }).techniques[0]).toBe('dtf');
    expect(recommendTechniques({ ...base, quantity: '25' }).techniques).toContain('dtg');
  });

  it('ranks screen printing first once the quantity amortizes the setup', () => {
    expect(recommendTechniques({ ...base, quantity: '50' }).techniques).toEqual([
      'screen',
      'dtf',
      'dtg',
    ]);
    expect(recommendTechniques({ ...base, quantity: '300' }).techniques[0]).toBe('screen');
  });

  it('uses the lower bound of a range, including Arabic-Indic digits', () => {
    expect(recommendTechniques({ ...base, quantity: '50 إلى 100' }).techniques[0]).toBe('screen');
    expect(recommendTechniques({ ...base, quantity: '٤' }).techniques[0]).toBe('dtf');
  });

  it('prefers durable treatments for workwear', () => {
    const workwear = recommendTechniques({ ...base, garment: 'workwear', quantity: '25' });
    expect(workwear.techniques.slice(0, 2)).toEqual(['vinyl', 'screen']);
  });

  it('prefers DTF/vinyl over screen on hoodies below large volumes', () => {
    const small = recommendTechniques({ ...base, garment: 'hoodie', quantity: '25' });
    // Below large volumes, screen printing must never rank above vinyl on
    // fleece — and with the 3-item cap it may drop out of the suggestions.
    if (small.techniques.includes('screen')) {
      expect(small.techniques.indexOf('vinyl')).toBeLessThan(small.techniques.indexOf('screen'));
    }

    const large = recommendTechniques({ ...base, garment: 'hoodie', quantity: '150' });
    expect(large.techniques[0]).toBe('screen');
  });

  it('returns no techniques and a hint when the quantity is missing or unusable', () => {
    for (const quantity of ['', 'abc', '0', '100-50']) {
      const result = recommendTechniques({ ...base, quantity });
      expect(result.techniques, quantity).toEqual([]);
      expect(result.noteKey, quantity).toBe('advisor.needQuantity');
    }
  });

  it('points visitors without a ready design to the design service', () => {
    expect(recommendTechniques({ ...base, designStatus: 'ready' }).noteKey).toBeNull();
    expect(recommendTechniques({ ...base, designStatus: 'need-design' }).noteKey).toBe(
      'advisor.designHelp',
    );
    expect(recommendTechniques({ ...base, designStatus: 'discuss' }).noteKey).toBe(
      'advisor.designHelp',
    );
  });

  it('stays within the suggestion cap and only proposes known techniques', () => {
    for (const garment of ['tshirt', 'hoodie', 'workwear', 'team', 'other'] as const) {
      for (const quantity of ['1', '9', '10', '49', '50', '999']) {
        const result = recommendTechniques({ ...base, garment, quantity });
        expect(result.techniques.length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
        for (const id of result.techniques) {
          expect(TECHNIQUE_IDS as readonly string[]).toContain(id);
        }
      }
    }
  });

  it('is deterministic for identical inputs', () => {
    const a: TechniqueId[] = recommendTechniques({ ...base, quantity: '75' }).techniques;
    const b: TechniqueId[] = recommendTechniques({ ...base, quantity: '75' }).techniques;
    expect(a).toEqual(b);
  });
});
