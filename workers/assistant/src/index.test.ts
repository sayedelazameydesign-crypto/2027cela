import { describe, it, expect } from 'vitest';
import worker, { type Env } from './index';

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`https://celia-mcp.example${path}`, init);
}

const chatBody = (content: string, lang = 'en') =>
  JSON.stringify({ lang, messages: [{ role: 'user', content }] });

describe('celia-mcp worker', () => {
  it('answers /health', async () => {
    const res = await worker.fetch(request('/health'), {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; features: string[] };
    expect(body.ok).toBe(true);
    expect(body.features).toContain('mcp');
  });

  it('answers /api/assistant with Workers AI when the binding works', async () => {
    const env: Env = {
      AI: {
        run: async () => ({ response: 'AI says hello' }),
      },
    };
    const res = await worker.fetch(
      request('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://celiaprint.pages.dev' },
        body: chatBody('hello there'),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reply: string; source: string };
    expect(body).toEqual({ reply: 'AI says hello', source: 'ai' });
  });

  it('falls back to the local engine when the model call fails', async () => {
    const env: Env = {
      ALLOWED_ORIGINS: 'https://celiaprint.pages.dev',
      AI: {
        run: async () => {
          throw new Error('model unavailable');
        },
      },
    };
    const res = await worker.fetch(
      request('/api/assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://celiaprint.pages.dev',
          'CF-Connecting-IP': '203.0.113.10',
        },
        body: chatBody('What are the prices?'),
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reply: string; source: string };
    expect(body.source).toBe('local');
    expect(body.reply).toContain('confirmed with you in writing');
  });

  it('rejects disallowed origins and invalid bodies', async () => {
    const env: Env = { ALLOWED_ORIGINS: 'https://celiaprint.pages.dev' };
    const badOrigin = await worker.fetch(
      request('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
        body: chatBody('hi'),
      }),
      env,
    );
    expect(badOrigin.status).toBe(403);

    const badBody = await worker.fetch(
      request('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.11' },
        body: JSON.stringify({ messages: [] }),
      }),
      env,
    );
    expect(badBody.status).toBe(400);
  });

  it('serves MCP initialize on /mcp (stateless streamable HTTP)', async () => {
    const res = await worker.fetch(
      request('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'vitest', version: '0.0.0' },
          },
        }),
      }),
      {},
    );
    expect(res.status).toBe(200);
    const raw = await res.text();
    // Stateless JSON response (or SSE frame) must carry our serverInfo.
    expect(raw).toContain('celia-print');
  });

  it('requires the bearer token on /mcp when MCP_AUTH_TOKEN is set', async () => {
    const env: Env = { MCP_AUTH_TOKEN: 's3cret' };
    const res = await worker.fetch(
      request('/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      }),
      env,
    );
    expect(res.status).toBe(401);
  });
});
