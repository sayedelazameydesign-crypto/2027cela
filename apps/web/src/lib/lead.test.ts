import { describe, it, expect } from 'vitest';
import { validateLead } from './lead';

const base = { name: 'Sara Ali', contact: 'sara@example.com', message: '' };

describe('validateLead', () => {
  it('accepts a name with an email', () => {
    expect(validateLead(base)).toEqual({ ok: true, value: base });
  });

  it('accepts a phone number and strips spaces and dashes', () => {
    const r = validateLead({ ...base, contact: '+20 100-123-4567' });
    expect(r).toEqual({ ok: true, value: { ...base, contact: '+201001234567' } });
  });

  it('reports the name and contact errors as i18n keys', () => {
    const r = validateLead({ name: 'A', contact: 'not a contact', message: '' });
    expect(r).toEqual({
      ok: false,
      errors: { name: 'form.nameRequired', contact: 'form.contactInvalid' },
    });
  });

  it('limits the note to 500 characters', () => {
    const r = validateLead({ ...base, message: 'x'.repeat(501) });
    expect(r).toEqual({ ok: false, errors: { message: 'form.messageTooLong' } });
  });
});
