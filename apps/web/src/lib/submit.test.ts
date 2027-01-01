import { describe, expect, it, vi } from 'vitest';
import { postQuote, quotePayload, sourceTag } from './submit';
import type { LeadInput } from './lead';

const lead: LeadInput = {
  name: 'Sara Ali',
  contact: 'sara@example.com',
  garment: 'tshirt',
  quantity: '50',
  neededBy: '2027-03-01',
  designStatus: 'ready',
  message: 'Two print positions',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('sourceTag', () => {
  it('tags a known service page as a page', () => {
    expect(sourceTag('/graphic-design')).toBe('page:graphic-design');
    expect(sourceTag('/custom-t-shirt-printing')).toBe('page:custom-t-shirt-printing');
    expect(sourceTag('garment-design')).toBe('page:garment-design');
  });

  it('tags anything else that is a plain slug as a campaign', () => {
    expect(sourceTag('/instagram')).toBe('campaign:instagram');
    expect(sourceTag('/facebook-nov')).toBe('campaign:facebook-nov');
  });

  it('refuses anything that is not a plain slug', () => {
    for (const value of ['/', '', '/../etc', '/Graphic-Design', 'a', '/x'.repeat(30)]) {
      expect(sourceTag(value), value).toBeNull();
    }
  });
});

describe('quotePayload', () => {
  it('carries the validated request, the locale, the tag and consent', () => {
    expect(quotePayload(lead, { sourceLabel: '/graphic-design', locale: 'en' })).toEqual({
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
      website: '',
    });
  });

  it('sends nulls instead of empty strings, and keeps the honeypot value', () => {
    const payload = quotePayload(
      { ...lead, neededBy: '', message: '' },
      { sourceLabel: '/', locale: 'ar', honeypot: 'http://spam.example' },
    );
    expect(payload.needed_by).toBeNull();
    expect(payload.message).toBeNull();
    expect(payload.source).toBeNull();
    expect(payload.website).toBe('http://spam.example');
  });
});

describe('postQuote', () => {
  it('reports success and passes the stored id through', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true, id: 'abc123' }, 201));
    const result = await postQuote(
      'https://example.test/submit',
      quotePayload(lead, { sourceLabel: '/shop', locale: 'en' }),
      fetchImpl as unknown as typeof fetch,
    );
    expect(result).toEqual({ status: 'ok', id: 'abc123' });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({
      name: 'Sara Ali',
      source: 'page:shop',
      consent: true,
    });
  });

  it('turns a 400 into "invalid" (a field the server refused)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: false, error: 'invalid' }, 400));
    const result = await postQuote(
      'https://example.test/submit',
      quotePayload(lead, { sourceLabel: '/', locale: 'en' }),
      fetchImpl as unknown as typeof fetch,
    );
    expect(result).toEqual({ status: 'invalid' });
  });

  it('turns a 500, a network failure, and a disabled endpoint into "error"', async () => {
    const failing = vi.fn().mockResolvedValue(jsonResponse({ ok: false }, 500));
    const offline = vi.fn().mockRejectedValue(new Error('offline'));
    const payload = quotePayload(lead, { sourceLabel: '/', locale: 'en' });

    expect(
      await postQuote('https://example.test/submit', payload, failing as unknown as typeof fetch),
    ).toEqual({ status: 'error' });
    expect(
      await postQuote('https://example.test/submit', payload, offline as unknown as typeof fetch),
    ).toEqual({ status: 'error' });
    expect(await postQuote('', payload, vi.fn() as unknown as typeof fetch)).toEqual({
      status: 'error',
    });
  });

  it('gives up on a request that hangs instead of freezing the summary', async () => {
    const hanging = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const result = await postQuote(
      'https://example.test/submit',
      quotePayload(lead, { sourceLabel: '/', locale: 'en' }),
      hanging as unknown as typeof fetch,
      10,
    );
    expect(result).toEqual({ status: 'error' });
  });
});
