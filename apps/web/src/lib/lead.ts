export const GARMENT_IDS = ['tshirt', 'hoodie', 'workwear', 'team', 'other'] as const;
export type GarmentId = (typeof GARMENT_IDS)[number];

export const DESIGN_STATUS_IDS = ['ready', 'need-design', 'discuss'] as const;
export type DesignStatusId = (typeof DESIGN_STATUS_IDS)[number];

export interface LeadInput {
  name: string;
  contact: string;
  garment: string;
  quantity: string;
  neededBy: string;
  designStatus: string;
  message: string;
}

export type LeadErrors = Partial<Record<keyof LeadInput, string>>;
export type LeadResult = { ok: true; value: LeadInput } | { ok: false; errors: LeadErrors };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d{7,15}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Minimum data for a garment-printing quote request: a name, one way to
 * reply (email or phone), the garment type, an approximate quantity, and
 * whether the design is ready. The needed-by date and a free note are
 * optional. No files are accepted here — the static site has no upload
 * backend, so designs are sent by the visitor inside WhatsApp/email.
 * Errors are i18n keys, so the page can show them in the visitor's language.
 */
export function validateLead(raw: LeadInput): LeadResult {
  const name = raw.name.trim();
  const contact = raw.contact.trim();
  const garment = raw.garment.trim();
  const quantity = raw.quantity.trim();
  const neededBy = raw.neededBy.trim();
  const designStatus = raw.designStatus.trim();
  const message = raw.message.trim();
  const errors: LeadErrors = {};

  if (name.length < 2 || name.length > 80) errors.name = 'form.nameRequired';

  const phone = contact.replace(/[\s()-]/g, '');
  if (!(EMAIL.test(contact) || PHONE.test(phone))) errors.contact = 'form.contactInvalid';

  if (!(GARMENT_IDS as readonly string[]).includes(garment)) {
    errors.garment = 'form.garmentRequired';
  }

  if (quantity.length < 1 || quantity.length > 30) errors.quantity = 'form.quantityRequired';

  if (neededBy !== '') {
    const parsed = DATE.test(neededBy) ? new Date(`${neededBy}T00:00:00Z`) : null;
    if (
      !parsed ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== neededBy
    ) {
      errors.neededBy = 'form.dateInvalid';
    }
  }

  if (!(DESIGN_STATUS_IDS as readonly string[]).includes(designStatus)) {
    errors.designStatus = 'form.designRequired';
  }

  if (message.length > 500) errors.message = 'form.messageTooLong';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      contact: EMAIL.test(contact) ? contact : phone,
      garment,
      quantity,
      neededBy,
      designStatus,
      message,
    },
  };
}
