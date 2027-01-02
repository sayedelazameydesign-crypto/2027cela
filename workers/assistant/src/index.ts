/**
 * Celia Print edge worker — one Worker, two public surfaces:
 *
 *   POST /api/assistant  AI chat for the website widget. The reply comes
 *                        from the configured provider chain (@repo/mcp-core):
 *                        external OpenAI-compatible API when AI_BASE_URL +
 *                        AI_API_KEY are set, else Workers AI (binding `AI`)
 *                        from a system prompt built from the site's own
 *                        data (@repo/mcp-core). When the binding is absent
 *                        or the model call fails, the same rule-based
 *                        engine the website ships
 *                        (apps/web/src/lib/assistant.ts) answers instead,
 *                        so the widget never goes silent.
 *   /mcp                 Hosted Model Context Protocol endpoint
 *                        (Streamable HTTP, stateless) exposing the same
 *                        read-only tools/resources as the local stdio
 *                        server (tools/mcp). Optional bearer auth via the
 *                        MCP_AUTH_TOKEN secret.
 *   GET  /health         Liveness probe.
 *
 * The worker stores nothing: no KV, no D1, no logs of chat content. Abuse
 * controls are in-code caps (message count/length, token cap, per-IP in-
 * isolate rate limit) plus the CORS origin allowlist from ALLOWED_ORIGINS.
 * See docs/ai-assistant.md for deployment and activation steps.
 */
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  answerWithAi,
  buildSystemPrompt,
  createCeliaMcpServer,
  type AssistantEnv,
  type ChatMessage,
} from '@repo/mcp-core';
import { answerAssistantQuestion } from '../../../apps/web/src/lib/assistant';
import { dictFor, type Lang } from '../../../apps/web/src/lib/i18n';
import { separationPrices, shopCatalog } from '../../../apps/web/src/lib/catalog';

export interface Env extends AssistantEnv {
  /** Comma-separated browser origins allowed to call /api/assistant. */
  ALLOWED_ORIGINS?: string;
  /** When set (wrangler secret), /mcp requires `Authorization: Bearer …`. */
  MCP_AUTH_TOKEN?: string;
}

const MAX_MESSAGES = 12;
const MAX_CONTENT_CHARS = 2000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 20;

/**
 * Hosted MCP endpoint: a fresh server + stateless web-standard transport
 * per request (`sessionIdGenerator` omitted = stateless mode;
 * `enableJsonResponse` returns plain JSON instead of SSE streams). This is
 * the transport the SDK itself delegates to under its Node HTTP transport,
 * built for Workers-style runtimes — no module-scope timers or background
 * work. (An earlier draft used an adapter package whose init starts a
 * setInterval that the Workers runtime forbids, and whose peer range pins
 * an older SDK — both verified locally with `wrangler dev --local`.)
 */
async function handleMcp(request: Request): Promise<Response> {
  const server = createCeliaMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = allowedOrigins(env);
  if (origin === '' || (!allowed.includes('*') && !allowed.includes(origin))) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id',
    Vary: 'Origin',
  };
}

function jsonResponse(request: Request, env: Env, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request, env) },
  });
}

function withCors(request: Request, env: Env, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsHeaders(request, env))) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Per-isolate sliding-window limiter (best-effort; see docs for the WAF option). */
const hitsByIp = new Map<string, number[]>();

function allowIp(ip: string, now = Date.now()): boolean {
  const fresh = (hitsByIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_PER_WINDOW) {
    hitsByIp.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  hitsByIp.set(ip, fresh);
  return true;
}

function parseAssistantBody(raw: unknown): { lang: Lang; messages: ChatMessage[] } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const body = raw as { lang?: unknown; messages?: unknown };
  const lang: Lang = body.lang === 'ar' ? 'ar' : 'en';
  if (!Array.isArray(body.messages) || body.messages.length === 0) return null;
  if (body.messages.length > MAX_MESSAGES) return null;
  const messages: ChatMessage[] = [];
  for (const item of body.messages) {
    if (typeof item !== 'object' || item === null) return null;
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string') return null;
    const trimmed = content.trim();
    if (trimmed === '' || trimmed.length > MAX_CONTENT_CHARS) return null;
    messages.push({ role, content: trimmed });
  }
  return { lang, messages };
}

async function handleAssistant(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...corsHeaders(request, env), 'Access-Control-Max-Age': '600' },
    });
  }
  if (request.method !== 'POST') {
    return jsonResponse(request, env, { error: 'method not allowed' }, 405);
  }

  const origin = request.headers.get('Origin') ?? '';
  const allowed = allowedOrigins(env);
  if (origin !== '' && allowed.length > 0 && !allowed.includes('*') && !allowed.includes(origin)) {
    return jsonResponse(request, env, { error: 'origin not allowed' }, 403);
  }

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!allowIp(ip)) {
    return jsonResponse(request, env, { error: 'rate limit exceeded' }, 429);
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonResponse(request, env, { error: 'invalid json' }, 400);
  }
  const parsed = parseAssistantBody(raw);
  if (!parsed) return jsonResponse(request, env, { error: 'invalid messages' }, 400);

  const system = buildSystemPrompt(parsed.lang);
  const aiReply = await answerWithAi(env, [
    { role: 'system', content: system },
    ...parsed.messages,
  ]);
  if (aiReply !== null) {
    return jsonResponse(request, env, { reply: aiReply, source: 'ai' });
  }

  const lastUser =
    [...parsed.messages].reverse().find((message) => message.role === 'user')?.content ?? '';
  const local = answerAssistantQuestion(lastUser, parsed.lang, dictFor(parsed.lang), {
    separationPrices,
    shopCatalog,
  });
  return jsonResponse(request, env, { reply: local.text, source: 'local' });
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === '/health') {
    return jsonResponse(request, env, {
      ok: true,
      service: 'celia-mcp',
      features: ['mcp', 'assistant'],
    });
  }

  if (pathname === '/mcp') {
    const expected = env.MCP_AUTH_TOKEN?.trim() ?? '';
    if (expected !== '' && request.headers.get('Authorization') !== `Bearer ${expected}`) {
      return jsonResponse(request, env, { error: 'unauthorized' }, 401);
    }
    const response = await handleMcp(request);
    return withCors(request, env, response);
  }

  if (pathname === '/api/assistant') {
    return handleAssistant(request, env);
  }

  return jsonResponse(request, env, { error: 'not found' }, 404);
}

export default { fetch: handleRequest };
