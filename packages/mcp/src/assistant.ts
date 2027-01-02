/**
 * Server-side brain of the website's AI assistant: it builds the system
 * prompt from the same site data modules the pages render (catalog prices,
 * services, techniques, contact), and calls Cloudflare Workers AI through
 * the binding injected by the Worker entry (workers/assistant).
 *
 * This module has no provider SDK and no secrets: the AI binding and the
 * model id come from the environment. When the binding is missing or the
 * model call fails, answerWithWorkersAi returns null and the caller falls
 * back to the on-page rule-based assistant (apps/web/src/lib/assistant.ts),
 * which answers from the same published data without sending anything.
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
  AI?: AiBindingLike;
  AI_MODEL?: string;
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
 * when the binding is absent or the call fails (the caller then falls back
 * to the local rule-based assistant).
 */
export async function answerWithWorkersAi(
  env: AssistantEnv,
  messages: ChatMessage[],
): Promise<string | null> {
  if (!env.AI) return null;
  try {
    const out = await env.AI.run(env.AI_MODEL?.trim() || DEFAULT_AI_MODEL, {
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
