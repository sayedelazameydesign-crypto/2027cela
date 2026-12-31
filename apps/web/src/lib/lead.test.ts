import { describe, it, expect, vi } from 'vitest';
import { localTodayISODate, parseQuantityNumbers, validateLead, type LeadInput } from './lead';

const base: LeadInput = {
  name: 'Sara Ali',
  contact: 'sara@example.com',
  garment: 'tshirt',
  quantity: '50',
  neededBy: '',
  designStatus: 'ready',
  message: '',
};

describe('validateLead', () => {
  it('accepts a complete printing request with an email', () => {
    expect(validateLead(base)).toEqual({ ok: true, value: base });
  });

  it('accepts a phone number and strips spaces and dashes', () => {
    const r = validateLead({ ...base, contact: '+20 100-123-4567' });
    expect(r).toEqual({ ok: true, value: { ...base, contact: '+201001234567' } });
  });

  it('trims surrounding whitespace from every field', () => {
    const r = validateLead({
      ...base,
      name: '  Sara Ali  ',
      quantity: ' 50-100 ',
      message: ' hi ',
    });
    expect(r).toEqual({ ok: true, value: { ...base, quantity: '50-100', message: 'hi' } });
  });

  it('reports the name and contact errors as i18n keys', () => {
    const r = validateLead({ ...base, name: 'A', contact: 'not a contact' });
    expect(r).toEqual({
      ok: false,
      errors: { name: 'form.nameRequired', contact: 'form.contactInvalid' },
    });
  });

  it('requires a known garment type', () => {
    expect(validateLead({ ...base, garment: '' })).toEqual({
      ok: false,
      errors: { garment: 'form.garmentRequired' },
    });
    expect(validateLead({ ...base, garment: 'spaceship' })).toEqual({
      ok: false,
      errors: { garment: 'form.garmentRequired' },
    });
  });

  it('requires an approximate quantity of 1 to 30 characters', () => {
    expect(validateLead({ ...base, quantity: '   ' })).toEqual({
      ok: false,
      errors: { quantity: 'form.quantityRequired' },
    });
    expect(validateLead({ ...base, quantity: 'x'.repeat(31) })).toEqual({
      ok: false,
      errors: { quantity: 'form.quantityRequired' },
    });
  });

  it('allows an empty needed-by date but rejects malformed or impossible dates', () => {
    expect(validateLead({ ...base, neededBy: '2027-01-15' }).ok).toBe(true);
    for (const neededBy of ['15/01/2027', '2027-13-01', '2027-02-30']) {
      expect(validateLead({ ...base, neededBy }), neededBy).toEqual({
        ok: false,
        errors: { neededBy: 'form.dateInvalid' },
      });
    }
  });

  it('requires a known design status', () => {
    expect(validateLead({ ...base, designStatus: '' })).toEqual({
      ok: false,
      errors: { designStatus: 'form.designRequired' },
    });
  });

  it('limits the note to 500 characters', () => {
    const r = validateLead({ ...base, message: 'x'.repeat(501) });
    expect(r).toEqual({ ok: false, errors: { message: 'form.messageTooLong' } });
  });

  it('requires an international phone number with a country code', () => {
    expect(validateLead({ ...base, contact: '0100 123 4567' })).toEqual({
      ok: false,
      errors: { contact: 'form.contactInvalid' },
    });
    expect(validateLead({ ...base, contact: '+1234567' }).ok).toBe(false);
    expect(validateLead({ ...base, contact: '0020 100 123 4567' })).toEqual({
      ok: true,
      value: { ...base, contact: '+201001234567' },
    });
  });

  it('accepts only plausible quantities: a positive amount, a range, or an amount with +', () => {
    for (const quantity of [
      '1',
      '50+',
      '1,000',
      '50-100',
      '50 - 100',
      '50 to 100',
      '50 إلى 100',
      '٥٠',
    ]) {
      expect(validateLead({ ...base, quantity }).ok, quantity).toBe(true);
    }
    for (const quantity of ['0', '0-10', '100-50', 'abc', '-5', '5.5']) {
      const r = validateLead({ ...base, quantity });
      expect(r.ok, quantity).toBe(false);
      if (!r.ok) expect(r.errors.quantity, quantity).toBe('form.quantityRequired');
    }
  });

  it('rejects past needed-by dates but accepts today and future dates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30)); // 2026-12-30 local time
    try {
      expect(validateLead({ ...base, neededBy: '2026-12-29' })).toEqual({
        ok: false,
        errors: { neededBy: 'form.dateInvalid' },
      });
      expect(validateLead({ ...base, neededBy: '2026-12-30' }).ok).toBe(true);
      expect(validateLead({ ...base, neededBy: '2027-01-15' }).ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('formats the local today as an ISO date', () => {
    expect(localTodayISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(localTodayISODate(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
  });

  describe('parseQuantityNumbers (shared with the technique advisor)', () => {
    it('extracts normalized numbers from plausible quantities', () => {
      expect(parseQuantityNumbers('50')).toEqual([50]);
      expect(parseQuantityNumbers('1,000')).toEqual([1000]);
      expect(parseQuantityNumbers('50-100')).toEqual([50, 100]);
      expect(parseQuantityNumbers('50 إلى 100')).toEqual([50, 100]);
      expect(parseQuantityNumbers('٥٠')).toEqual([50]); // Arabic-Indic digits
      expect(parseQuantityNumbers('۵۰')).toEqual([50]); // Persian digits
      expect(parseQuantityNumbers('50 to 100')).toEqual([50, 100]);
    });

    it('returns null for implausible or reversed quantities', () => {
      expect(parseQuantityNumbers('')).toBeNull();
      expect(parseQuantityNumbers('abc')).toBeNull();
      expect(parseQuantityNumbers('0')).toBeNull();
      expect(parseQuantityNumbers('100-50')).toBeNull();
      expect(parseQuantityNumbers('-5')).toBeNull();
      expect(parseQuantityNumbers('5.5')).toBeNull();
      expect(parseQuantityNumbers('1'.repeat(31))).toBeNull();
    });
  });
});
