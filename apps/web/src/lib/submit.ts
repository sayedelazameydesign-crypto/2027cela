/**
 * Sending a quote request to the backend.
 *
 * The form still lets the visitor preview the request and send it themselves
 * on WhatsApp or email. This module adds the direct path: the validated
 * request is posted to the Supabase edge function `submit-quote`, which
 * re-validates every field and the page/campaign tag before storing the row.
 *
 * Nothing here is trusted by the server: `sourceTag` only ever produces
 * `page:<known page>`, `campaign:<slug>`, or nothing at all.
 */

import type { LeadInput } from './lead';
import { SOURCE_SLUG } from './source';

/** Pages that may source a request — kept in step with the edge function. */
export const QUOTE_PAGES = [
  'graphic-design',
  'garment-design',
  'custom-t-shirt-printing',
  'screen-printing',
  'color-separation',
  'shop',
  'printing-guide',
] as const;

/**
 * Turn the display label ("/graphic-design", "/instagram") into the limited
 * tag the server accepts. Unknown pages become campaign tags, and anything
 * that is not a plain slug becomes null (the server stores `unknown`).
 */
export function sourceTag(label: string): string | null {
  const slug = label.replace(/^\/+/, '').replace(/\/+$/, '');
  if (!SOURCE_SLUG.test(slug)) return null;
  if ((QUOTE_PAGES as readonly string[]).includes(slug)) return `page:${slug}`;
  return `campaign:${slug}`;
}

/** The JSON body of `POST /functions/v1/submit-quote`. */
export interface QuoteRequestPayload {
  name: string;
  contact: string;
  garment: string;
  quantity: string;
  needed_by: string | null;
  design_status: string;
  message: string | null;
  locale: 'en' | 'ar';
  source: string | null;
  consent: true;
  /** Honeypot: real visitors leave it empty. */
  website: string;
}

export function quotePayload(
  lead: LeadInput,
  opts: { sourceLabel: string; locale: 'en' | 'ar'; honeypot?: string },
): QuoteRequestPayload {
  return {
    name: lead.name,
    contact: lead.contact,
    garment: lead.garment,
    quantity: lead.quantity,
    needed_by: lead.neededBy === '' ? null : lead.neededBy,
    design_status: lead.designStatus,
    message: lead.message === '' ? null : lead.message,
    locale: opts.locale,
    source: sourceTag(opts.sourceLabel),
    consent: true,
    website: opts.honeypot ?? '',
  };
}

export type SubmitResult =
  | { status: 'ok'; id: string | null }
  | { status: 'invalid' }
  | { status: 'error' };

/**
 * POST one request. `invalid` means the server rejected a field (the form and
 * the server should already agree, so this is a safety net); anything else —
 * offline, timeout, 5xx, a disabled endpoint — is `error`, and the visitor
 * keeps the summary to send by WhatsApp or email.
 */
export async function postQuote(
  endpoint: string,
  payload: QuoteRequestPayload,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 12000,
): Promise<SubmitResult> {
  if (endpoint === '') return { status: 'error' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.status === 400) return { status: 'invalid' };
    if (!response.ok) return { status: 'error' };
    const body: unknown = await response.json().catch(() => null);
    const id =
      typeof body === 'object' && body !== null && typeof (body as { id?: unknown }).id === 'string'
        ? (body as { id: string }).id
        : null;
    return { status: 'ok', id };
  } catch {
    return { status: 'error' };
  } finally {
    clearTimeout(timer);
  }
}
