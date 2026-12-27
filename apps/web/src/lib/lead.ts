export interface LeadInput {
  name: string;
  contact: string;
  message: string;
}

export type LeadErrors = Partial<Record<keyof LeadInput, string>>;
export type LeadResult = { ok: true; value: LeadInput } | { ok: false; errors: LeadErrors };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d{7,15}$/;

/**
 * Minimum data only: a name and one way to reply (email or phone), plus an
 * optional note. Errors are i18n keys, so the page can show them in the
 * visitor's language.
 */
export function validateLead(raw: LeadInput): LeadResult {
  const name = raw.name.trim();
  const contact = raw.contact.trim();
  const message = raw.message.trim();
  const errors: LeadErrors = {};

  if (name.length < 2 || name.length > 80) errors.name = 'form.nameRequired';

  const phone = contact.replace(/[\s()-]/g, '');
  if (!(EMAIL.test(contact) || PHONE.test(phone))) errors.contact = 'form.contactInvalid';

  if (message.length > 500) errors.message = 'form.messageTooLong';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, contact: EMAIL.test(contact) ? contact : phone, message } };
}
