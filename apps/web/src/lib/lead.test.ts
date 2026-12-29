import { describe, it, expect } from 'vitest';
import { validateLead, type LeadInput } from './lead';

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
});
