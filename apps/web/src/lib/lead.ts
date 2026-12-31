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
// International phone numbers only: +, a non-zero country-code digit, then
// 7-14 more digits (E.164-style, 8-15 digits total after the +).
const PHONE = /^\+[1-9]\d{7,14}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// A single approximate amount ("50", "1,000", "1000+") or a range
// ("50-100", "50 - 100", "50 to 100", "50 إلى 100").
const QUANTITY = /^\d{1,7}(?:\s*(?:[-–—]|to|إلى)\s*\d{1,7})?\+?$/i;

/** Local calendar date (YYYY-MM-DD) used to reject past needed-by dates. */
export function localTodayISODate(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function normalizePhone(contact: string): string {
  const stripped = contact.replace(/[\s()-]/g, '');
  // Accept the international "00" prefix as equivalent to "+".
  return stripped.startsWith('00') ? `+${stripped.slice(2)}` : stripped;
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

function isPlausibleQuantity(quantity: string): boolean {
  return parseQuantityNumbers(quantity) !== null;
}

/**
 * Normalized positive numbers inside a plausible quantity string
 * ("50" -> [50], "1,000" -> [1000], "50 إلى 100" -> [50, 100], Arabic-Indic
 * digits "٥٠" -> [50]); null when the string is not a usable approximate
 * quantity. Shared by the quote validation and the technique advisor.
 */
export function parseQuantityNumbers(quantity: string): number[] | null {
  if (quantity.length < 1 || quantity.length > 30) return null;
  const normalized = normalizeDigits(quantity).replace(/,/g, '').trim();
  if (!QUANTITY.test(normalized)) return null;
  const numbers = normalized.match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length === 0 || numbers.some((n) => n < 1)) return null;
  // A reversed range such as "100-50" is not a usable approximate quantity.
  if (numbers.length >= 2 && (numbers[0] ?? 0) > (numbers[1] ?? 0)) return null;
  return numbers;
}

/**
 * Minimum data for a garment-printing quote request: a name, one way to
 * reply (email or phone with country code), the garment type, an approximate
 * quantity (a positive number or range), and whether the design is ready.
 * The needed-by date is optional but, when given, must be today or later.
 * No files are accepted here — the static site has no upload backend, so
 * designs are sent by the visitor inside WhatsApp/email.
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

  const phone = normalizePhone(contact);
  if (!(EMAIL.test(contact) || PHONE.test(phone))) errors.contact = 'form.contactInvalid';

  if (!(GARMENT_IDS as readonly string[]).includes(garment)) {
    errors.garment = 'form.garmentRequired';
  }

  if (!isPlausibleQuantity(quantity)) errors.quantity = 'form.quantityRequired';

  if (neededBy !== '') {
    const parsed = DATE.test(neededBy) ? new Date(`${neededBy}T00:00:00Z`) : null;
    if (
      !parsed ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== neededBy ||
      neededBy < localTodayISODate()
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
