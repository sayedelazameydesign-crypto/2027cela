/**
 * Supabase Edge Function: POST /functions/v1/submit-quote
 *
 * The quote form on celiaprint.pages.dev posts here. Everything the browser
 * sends is re-validated in this function — nothing is trusted because it came
 * from the page:
 *
 * - the page/campaign a request came from must match a fixed format and, for
 *   `page:`, must be one of the site's real pages; anything else is stored as
 *   `unknown` instead of being echoed back,
 * - name/contact/garment/quantity/design/deadline/note follow the same rules
 *   as the form (and stricter database constraints back them up),
 * - consent must be present, and a filled honeypot field is silently dropped.
 *
 * The insert uses the service role key that Supabase injects into the
 * function, so the table itself stays closed to the public (`revoke all` +
 * RLS with no policies).
 *
 * The pure helpers below are exported so the repository tests can pin the
 * validation rules against the client's `lead.ts` — the deployed copy and the
 * tested copy are the same file.
 */

export const GARMENTS = ['tshirt', 'hoodie', 'workwear', 'team', 'other'] as const;
export const DESIGN_STATUSES = ['ready', 'need-design', 'discuss'] as const;
export const LOCALES = ['en', 'ar'] as const;

/** Pages that may legitimately source a request (must match the site). */
export const KNOWN_PAGES = [
  'graphic-design',
  'garment-design',
  'custom-t-shirt-printing',
  'screen-printing',
  'color-separation',
  'shop',
  'printing-guide',
] as const;

/** Origins allowed to call this function from a browser. */
export const ALLOWED_ORIGINS = [
  'https://celiaprint.pages.dev',
  'http://localhost:4173',
  'http://localhost:5173',
] as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+[1-9]\d{7,14}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const QUANTITY = /^\d{1,7}(?:\s*(?:[-–—]|to|إلى)\s*\d{1,7})?\+?$/i;
const SOURCE = /^(page|campaign):([a-z0-9-]{2,40})$/;

export interface QuoteRow {
  source: string;
  locale: string;
  name: string;
  contact: string;
  garment: string;
  quantity: string;
  needed_by: string | null;
  design_status: string;
  message: string | null;
}

export type QuoteResult =
  | { ok: true; row: QuoteRow }
  | { ok: false; fields: string[] };

export type RawQuote = Record<string, unknown>;

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Reduce whatever the browser sent to one of three shapes:
 * `page:<slug>` (an allowlisted page), `campaign:<slug>` (a tag the owner
 * created), or `unknown`. The database constraint accepts exactly these.
 */
export function normaliseSource(raw: unknown): string {
  const match = SOURCE.exec(str(raw));
  if (!match) return 'unknown';
  const kind = match[1];
  const slug = match[2] ?? '';
  if (kind === 'page' && !(KNOWN_PAGES as readonly string[]).includes(slug)) return 'unknown';
  return `${kind}:${slug}`;
}

function normaliseDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

function plausibleQuantity(raw: string): string | null {
  if (raw.length < 1 || raw.length > 30) return null;
  const normalised = normaliseDigits(raw).replace(/,/g, '').trim();
  if (!QUANTITY.test(normalised)) return null;
  const numbers = (normalised.match(/\d+/g) ?? []).map(Number);
  if (numbers.length === 0 || numbers.some((n) => n < 1)) return null;
  if (numbers.length >= 2 && (numbers[0] ?? 0) > (numbers[1] ?? 0)) return null;
  return raw;
}

function validContact(raw: string): string | null {
  const stripped = raw.replace(/[\s()-]/g, '');
  const phone = stripped.startsWith('00') ? `+${stripped.slice(2)}` : stripped;
  if (EMAIL.test(raw)) return raw;
  if (PHONE.test(phone)) return phone;
  return null;
}

/**
 * Validate one request. `todayISO` is injected so the deadline rule is
 * deterministic in tests; the handler passes the current UTC date.
 */
export function validateQuote(raw: RawQuote, todayISO: string): QuoteResult {
  const fields: string[] = [];

  const name = str(raw.name);
  if (name.length < 2 || name.length > 80) fields.push('name');

  const contact = validContact(str(raw.contact));
  if (contact === null) fields.push('contact');

  const garment = str(raw.garment);
  if (!(GARMENTS as readonly string[]).includes(garment)) fields.push('garment');

  const quantity = plausibleQuantity(str(raw.quantity));
  if (quantity === null) fields.push('quantity');

  const neededByRaw = str(raw.needed_by ?? raw.neededBy);
  let neededBy: string | null = null;
  if (neededByRaw !== '') {
    const parsed = DATE.test(neededByRaw) ? new Date(`${neededByRaw}T00:00:00Z`) : null;
    if (
      !parsed ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== neededByRaw ||
      neededByRaw < todayISO
    ) {
      fields.push('needed_by');
    } else {
      neededBy = neededByRaw;
    }
  }

  const designStatus = str(raw.design_status ?? raw.designStatus);
  if (!(DESIGN_STATUSES as readonly string[]).includes(designStatus)) fields.push('design_status');

  const message = str(raw.message);
  if (message.length > 500) fields.push('message');

  const locale = str(raw.locale);
  if (!(LOCALES as readonly string[]).includes(locale)) fields.push('locale');

  // Consent is required before anything is stored.
  if (raw.consent !== true) fields.push('consent');

  if (fields.length > 0) return { ok: false, fields };
  return {
    ok: true,
    row: {
      source: normaliseSource(raw.source),
      locale,
      name,
      contact: contact as string,
      garment,
      quantity: quantity as string,
      needed_by: neededBy,
      design_status: designStatus,
      message: message === '' ? null : message,
    },
  };
}

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin !== null && (ALLOWED_ORIGINS as readonly string[]).includes(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://celiaprint.pages.dev',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

interface DenoLike {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
}

function deno(): DenoLike | null {
  const candidate = (globalThis as { Deno?: DenoLike }).Deno;
  return candidate && typeof candidate.serve === 'function' ? candidate : null;
}

/** Insert one validated row with the service role key. */
export async function insertQuote(
  row: QuoteRow,
  supabaseUrl: string,
  serviceRoleKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const response = await fetchImpl(`${supabaseUrl}/rest/v1/quote_requests`, {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!response.ok) return null;
  const created = (await response.json()) as { id?: string }[];
  return created[0]?.id ?? null;
}

export async function handleRequest(
  request: Request,
  env: { get(key: string): string | undefined },
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const origin = request.headers.get('origin');
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, origin);

  const text = await request.text();
  if (text.length > 5000) return json({ ok: false, error: 'too_large' }, 413, origin);

  let raw: RawQuote;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return json({ ok: false, error: 'invalid_json' }, 400, origin);
    }
    raw = parsed as RawQuote;
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, origin);
  }

  // Honeypot: a real visitor never fills this hidden field. Answer as if it
  // worked, without writing anything.
  if (str(raw.website) !== '') return json({ ok: true, id: null }, 202, origin);

  const result = validateQuote(raw, new Date().toISOString().slice(0, 10));
  if (!result.ok) return json({ ok: false, error: 'invalid', fields: result.fields }, 400, origin);

  const supabaseUrl = env.get('SUPABASE_URL');
  const serviceRoleKey = env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ ok: false, error: 'not_configured' }, 503, origin);
  }

  try {
    const id = await insertQuote(result.row, supabaseUrl, serviceRoleKey, fetchImpl);
    if (id === null) return json({ ok: false, error: 'server' }, 500, origin);
    return json({ ok: true, id }, 201, origin);
  } catch {
    return json({ ok: false, error: 'server' }, 500, origin);
  }
}

const runtime = deno();
if (runtime) {
  runtime.serve((request: Request) => handleRequest(request, runtime.env));
}
