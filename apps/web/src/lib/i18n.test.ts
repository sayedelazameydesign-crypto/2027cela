import { describe, it, expect } from 'vitest';
import en from '../i18n/en.json';
import ar from '../i18n/ar.json';
import { t } from './i18n';

describe('translations', () => {
  it('English and Arabic have exactly the same keys', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('every message keeps the same {placeholders} in both languages', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const key of Object.keys(en)) {
      const k = key as keyof typeof en;
      expect(placeholders(ar[k]), key).toBe(placeholders(en[k]));
    }
  });

  it('fills placeholders and falls back to the key when missing', () => {
    expect(t(en, 'calc.total', { usd: '$10' })).toBe('Estimated total: $10');
    expect(t(en, 'does.not.exist')).toBe('does.not.exist');
  });
});
