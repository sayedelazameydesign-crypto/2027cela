import { describe, expect, it, vi } from 'vitest';
import { validateLead, type LeadInput } from '../../apps/web/src/lib/lead';
import {
  KNOWN_PAGES,
  handleRequest,
  normaliseSource,
  validateQuote,
} from '../../supabase/functions/submit-quote/index.ts';

/**
 * The edge function is the only thing standing between the public form and
 * the database, so its rules are pinned here — and compared with the form's
 * own validation (`lead.ts`) on the same inputs, so the two cannot drift.
 */

const TODAY = '2027-01-01';

function row(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    name: 'Sara Ali',
    contact: 'sara@example.com',
    garment: 'tshirt',
    quantity: '50',
    needed_by: '2027-03-01',
    design_status: 'ready',
    message: 'Two print positions',
    locale: 'en',
    source: 'page:graphic-design',
    consent: true,
    ...overrides,
  };
}

function asLead(raw: Record<string, unknown>): LeadInput {
  return {
    name: String(raw.name ?? ''),
    contact: String(raw.contact ?? ''),
    garment: String(raw.garment ?? ''),
    quantity: String(raw.quantity ?? ''),
    neededBy: String(raw.needed_by ?? ''),
    designStatus: String(raw.design_status ?? ''),
    message: String(raw.message ?? ''),
  };
}

describe('the edge function accepts exactly what the form accepts', () => {
  const cases: { label: string; raw: Record<string, unknown> }[] = [
    { label: 'valid email', raw: row() },
    { label: 'valid phone', raw: row({ contact: '+201126212452' }) },
    { label: 'no deadline', raw: row({ needed_by: '' }) },
    { label: 'no note', raw: row({ message: '' }) },
    { label: 'arabic-indic quantity', raw: row({ quantity: '٥٠' }) },
    { label: 'quantity range', raw: row({ quantity: '50 - 100' }) },
    { label: 'name too short', raw: row({ name: 'S' }) },
    { label: 'bad email', raw: row({ contact: 'sara@' }) },
    { label: 'local phone without country code', raw: row({ contact: '01001234567' }) },
    { label: 'unknown garment', raw: row({ garment: 'mug' }) },
    { label: 'zero quantity', raw: row({ quantity: '0' }) },
    { label: 'reversed range', raw: row({ quantity: '100-50' }) },
    { label: 'past deadline', raw: row({ needed_by: '2026-12-31' }) },
    { label: 'impossible date', raw: row({ needed_by: '2027-02-31' }) },
    { label: 'unknown design status', raw: row({ design_status: 'maybe' }) },
    { label: 'note too long', raw: row({ message: 'x'.repeat(501) }) },
  ];

  for (const { label, raw } of cases) {
    it(label, () => {
      const client = validateLead(asLead(raw));
      const server = validateQuote(raw, TODAY);
      expect(server.ok, label).toBe(client.ok);
    });
  }

  it('requires consent and a known locale on the server, which the form implies', () => {
    expect(validateQuote(row({ consent: false }), TODAY)).toMatchObject({
      ok: false,
      fields: ['consent'],
    });
    expect(validateQuote(row({ consent: 'yes' }), TODAY)).toMatchObject({ ok: false });
    expect(validateQuote(row({ locale: 'fr' }), TODAY)).toMatchObject({
      ok: false,
      fields: ['locale'],
    });
  });

  it('strips what the browser may not send: unknown fields are ignored', () => {
    const result = validateQuote(row({ admin: true, status: 'won' }), TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.keys(result.row).sort()).toEqual([
        'contact',
        'design_status',
        'garment',
        'locale',
        'message',
        'name',
        'needed_by',
        'quantity',
        'source',
      ]);
    }
  });
});

describe('the server decides the source tag, not the browser', () => {
  it('accepts a known page', () => {
    for (const page of KNOWN_PAGES) {
      expect(normaliseSource(`page:${page}`)).toBe(`page:${page}`);
    }
  });

  it('accepts a campaign slug but not an unknown page', () => {
    expect(normaliseSource('campaign:instagram')).toBe('campaign:instagram');
    expect(normaliseSource('page:admin-panel')).toBe('unknown');
  });

  it('never echoes a value that is not a plain tag', () => {
    for (const raw of [
      '',
      '/graphic-design',
      'page:../../etc/passwd',
      'page:<script>',
      'page:' + 'x'.repeat(41),
      'PAGE:shop',
      null,
      42,
      { source: 'page:shop' },
    ]) {
      expect(normaliseSource(raw)).toBe('unknown');
    }
  });
});

describe('the handler', () => {
  const env = { get: (key: string) => (key === 'SUPABASE_URL' ? 'https://db.test' : 'service-key') };

  function request(body: unknown, method = 'POST', origin = 'https://celiaprint.pages.dev') {
    return new Request('https://fn.test/submit-quote', {
      method,
      headers: { 'Content-Type': 'application/json', origin },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
  }

  const stored = vi.fn().mockResolvedValue(
    new Response(JSON.stringify([{ id: '0f0f0f0f-1111-2222-3333-444455556666' }]), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

  it('answers the preflight with the allowed origin', async () => {
    const response = await handleRequest(
      request(undefined, 'OPTIONS'),
      env,
      stored as unknown as typeof fetch,
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://celiaprint.pages.dev');
  });

  it('stores a valid request and returns its id', async () => {
    const response = await handleRequest(request(row()), env, stored as unknown as typeof fetch);
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      id: '0f0f0f0f-1111-2222-3333-444455556666',
    });
  });

  it('rejects an invalid field list without touching the database', async () => {
    const spy = vi.fn();
    const response = await handleRequest(
      request(row({ contact: '01001234567' })),
      env,
      spy as unknown as typeof fetch,
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, error: 'invalid' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('stores "unknown" when the source is not an allowed tag', async () => {
    const spy = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify([{ id: 'abc' }]), { status: 201 }));
    await handleRequest(request(row({ source: 'page:../../etc' })), env, spy as unknown as typeof fetch);
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({ source: 'unknown' });
  });

  it('answers a bot that fills the honeypot without storing anything', async () => {
    const spy = vi.fn();
    const response = await handleRequest(
      request(row({ website: 'http://spam.example' })),
      env,
      spy as unknown as typeof fetch,
    );
    expect(response.status).toBe(202);
    expect(spy).not.toHaveBeenCalled();
  });

  it('reports a database failure instead of pretending it worked', async () => {
    const failing = vi.fn().mockResolvedValue(new Response('nope', { status: 500 }));
    const response = await handleRequest(
      request(row()),
      env,
      failing as unknown as typeof fetch,
    );
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ ok: false, error: 'server' });
  });

  it('only answers POST and OPTIONS', async () => {
    const response = await handleRequest(request(undefined, 'GET'), env);
    expect(response.status).toBe(405);
  });
});
