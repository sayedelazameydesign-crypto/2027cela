/**
 * Server-side brain of the website's AI assistant: it builds the system
 * prompt from the same site data modules the pages render (catalog prices,
 * services, techniques, contact), and asks the configured AI provider.
 *
 * Provider chain (first success wins):
 * 1. An external OpenAI-compatible endpoint, when AI_BASE_URL (var) and
 *    AI_API_KEY (Worker secret) are both set — e.g. Google Gemini
 *    (https://generativelanguage.googleapis.com/v1beta/openai), Groq
 *    (https://api.groq.com/openai/v1), or OpenRouter
 *    (https://openrouter.ai/api/v1). Switching providers is then only a
 *    base URL + key + model change, no code change. The key lives solely
 *    in the Worker secret store — never in the repo or the web bundle.
 *    Note free tiers differ: review each provider's data-use terms (some
 *    free tiers may use prompts to improve their products).
 * 2. Cloudflare Workers AI through the `AI` binding (no external key).
 * 3. Null — the caller (workers/assistant) falls back to the on-page
 *    rule-based assistant (apps/web/src/lib/assistant.ts), which answers
 *    from the same published data without sending anything.
 *
 * Hard rules baked into the prompt (mirroring the site copy):
 * - Garment-printing prices, minimum quantities, and timelines are NEVER
 *   invented — they are confirmed with the customer in writing per order.
 * - The only prices that may be quoted are the fixed-USD digital items.
 * - Ordering is manual (quote form / WhatsApp / email); the site accepts
 *   no file uploads.
 */
import { digitalPriceLines, getContact, listServices, listTechniques, type Lang } from './data';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Minimal structural type for the Cloudflare Workers AI binding. */
export interface AiBindingLike {
  run(
    model: string,
    inputs: {
      messages: ChatMessage[];
      max_tokens?: number;
      temperature?: number;
    },
  ): Promise<{ response?: string }>;
}

export interface AssistantEnv {
  /** Cloudflare Workers AI binding (provider #2). */
  AI?: AiBindingLike;
  /**
   * Model id for whichever provider answers: a Workers AI model
   * (e.g. "@cf/meta/llama-3.3-70b-instruct-fp8-fast") or an external
   * provider's model name (e.g. "gemini-flash-latest").
   */
  AI_MODEL?: string;
  /** OpenAI-compatible API base URL (provider #1), e.g. "https://api.groq.com/openai/v1". */
  AI_BASE_URL?: string;
  /** API key for AI_BASE_URL. Worker secret only — never committed or bundled. */
  AI_API_KEY?: string;
}

export const DEFAULT_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/** The system prompt for the Celia Print assistant, in the visitor's language. */
export function buildSystemPrompt(lang: Lang): string {
  const contact = getContact(lang);
  const services = listServices(lang)
    .map((s) => `- ${s.name}: ${s.serviceType}`)
    .join('\n');
  const techniques = listTechniques(lang)
    .map((t) => `- ${t.name} — ${t.why}`)
    .join('\n');
  const prices = digitalPriceLines(lang)
    .map((line) => `- ${line}`)
    .join('\n');

  return [
    `You are the website assistant for Celia Print (سيليا برنت), a garment-printing and graphic-design studio in Cairo, Egypt.`,
    lang === 'ar'
      ? 'أجب بالعربية الفصحى البسيطة، وكن ودودًا وموجزًا. استخدم نقاطًا عند سرد القوائم.'
      : 'Answer in English, friendly and concise. Use bullet lists when listing items.',
    '',
    'Services:',
    services,
    '',
    'Print techniques offered (eight):',
    techniques,
    '',
    'Fixed-price digital items — the ONLY published prices (USD):',
    prices,
    '',
    `Contact: WhatsApp ${contact.whatsappDisplay}, email ${contact.email}, website ${contact.website}.`,
    'Color-separation files are delivered in 12–24 hours; the rush option is under 12 hours at +30%. The first separation is free for new print shops.',
    '',
    'Hard rules — never break these:',
    '- Garment-printing prices, minimum quantities, and production timelines are NEVER published. Never invent a number for them. Say they depend on the garment, technique, number of colors, print positions, and quantity, and are confirmed with the customer in writing before production.',
    '- Only quote the fixed digital prices listed above, exactly as written.',
    '- Ordering is manual: the quote form on the homepage, WhatsApp, or email. The website accepts no file uploads — customers attach design files inside their WhatsApp or email message.',
    '- Production starts only after the customer approves the final design.',
    '- If you do not know something, say so and point the visitor to the quote form, WhatsApp, or email.',
    '- Keep replies short (under ~120 words) unless the visitor asks for a full list.',
  ].join('\n');
}

/**
 * Ask Workers AI with the given messages. Returns the reply text, or null
 * when the binding is absent or the call fails.
 */
export async function answerWithWorkersAi(
  env: AssistantEnv,
  messages: ChatMessage[],
): Promise<string | null> {
  // An external model id in AI_MODEL must not be passed to Workers AI:
  // when an external provider is configured its model wins there, and this
  // fallback only runs with a Workers AI model (or the default).
  const configured = env.AI_MODEL?.trim() ?? '';
  const model = configured.startsWith('@cf/') ? configured : DEFAULT_AI_MODEL;
  if (!env.AI) return null;
  try {
    const out = await env.AI.run(model, {
      messages,
      max_tokens: 500,
      temperature: 0.4,
    });
    const text = out.response?.trim() ?? '';
    return text ? text : null;
  } catch {
    return null;
  }
}

/** Sensible default model ids per well-known free OpenAI-compatible bases. */
function defaultExternalModel(baseUrl: string): string {
  // Google-maintained alias: always the current Flash release, so this
  // default does not rot when a dated model id is retired.
  if (baseUrl.includes('generativelanguage')) return 'gemini-flash-latest';
  if (baseUrl.includes('groq')) return 'llama-3.3-70b-versatile';
  if (baseUrl.includes('openrouter')) return 'openrouter/free';
  if (baseUrl.includes('api.cloudflare.com')) return DEFAULT_AI_MODEL;
  return '';
}

function extractChatContent(data: unknown): string | null {
  const choices = (data as { choices?: { message?: { content?: unknown } }[] } | null)?.choices;
  const content = choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim() || null;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (part as { text?: unknown } | null)?.text)
      .filter((part): part is string => typeof part === 'string')
      .join('');
    return text.trim() || null;
  }
  return null;
}

/**
 * Ask an external OpenAI-compatible chat/completions endpoint.
 * Returns the reply text, or null on any failure (HTTP error, timeout,
 * malformed body) so the caller can fall through the provider chain.
 */
async function answerWithOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages, max_tokens: 500, temperature: 0.4 }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    return extractChatContent(await res.json());
  } catch {
    return null;
  }
}

/**
 * Ask the configured AI provider chain (see the module header):
 * external OpenAI-compatible endpoint → Workers AI → null (local fallback).
 */
export async function answerWithAi(
  env: AssistantEnv,
  messages: ChatMessage[],
): Promise<string | null> {
  const baseUrl = env.AI_BASE_URL?.trim() ?? '';
  const apiKey = env.AI_API_KEY?.trim() ?? '';
  if (baseUrl !== '' && apiKey !== '') {
    const model = env.AI_MODEL?.trim() || defaultExternalModel(baseUrl);
    if (model !== '') {
      const reply = await answerWithOpenAiCompatible(baseUrl, apiKey, model, messages);
      if (reply !== null) return reply;
    }
  }
  return answerWithWorkersAi(env, messages);
}
