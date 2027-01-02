/**
 * Smart-assistant panel (progressive enhancement, lazy-loaded).
 *
 * chrome.ts injects a small launcher button on every page and dynamic-
 * imports this module on first click or idle time, so pages that never
 * open the assistant pay nothing for it. The panel is a native <dialog>:
 * Esc, focus handling, and focus return come from the platform.
 *
 * Answers come from the hosted AI endpoint (POST /api/assistant on the
 * Cloudflare Worker) when VITE_ASSISTANT_ENDPOINT is set at build time;
 * otherwise — or when the endpoint is unreachable — the local rule-based
 * engine (./lib/assistant) answers from the site's own published data.
 * Either way the visitor's messages are never stored by this site: the
 * cloud path sends them only to generate the reply (the panel's
 * disclosure line says so), and the local path sends nothing at all.
 * All rendering uses textContent — never innerHTML with user input.
 */
import { answerAssistantQuestion, type AssistantCatalogData } from './lib/assistant';
import { dictFor, t, type Dict, type Lang } from './lib/i18n';
import { whatsappUrl } from './lib/whatsapp';
import siteConfig from '../site.config.json';

/** Cloud endpoint; empty (unset at build) means local-only answers. */
const ENDPOINT = (import.meta.env.VITE_ASSISTANT_ENDPOINT ?? '').trim();

interface UiMessage {
  role: 'user' | 'assistant';
  content: string;
}

const CHIP_KEYS = [
  'assistant.chip.prices',
  'assistant.chip.techniques',
  'assistant.chip.separation',
  'assistant.chip.order',
  'assistant.chip.design',
] as const;

let built = false;
let dialog!: HTMLDialogElement;
let messagesEl!: HTMLElement;
let inputEl!: HTMLInputElement;
let statusEl!: HTMLElement;
let waLink!: HTMLAnchorElement;
let dict!: Dict;
let lang!: Lang;
const history: UiMessage[] = [];
let catalogPromise: Promise<AssistantCatalogData> | null = null;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function appendMessage(role: UiMessage['role'], text: string): void {
  messagesEl.append(h('p', text, `assistant-msg is-${role}`));
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

/** The price-bearing catalog chunk loads only when a local answer needs it. */
function loadCatalog(): Promise<AssistantCatalogData> {
  catalogPromise ??= import('./lib/catalog').then((m) => ({
    separationPrices: m.separationPrices,
    shopCatalog: m.shopCatalog,
  }));
  return catalogPromise;
}

async function askCloud(): Promise<string | null> {
  if (ENDPOINT === '') return null;
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang, messages: history.slice(-12) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { reply?: unknown };
    return typeof data.reply === 'string' && data.reply.trim() !== '' ? data.reply : null;
  } catch {
    return null;
  }
}

async function send(raw: string): Promise<void> {
  const text = raw.trim();
  if (text === '') return;
  history.push({ role: 'user', content: text });
  appendMessage('user', text);

  // Offer the WhatsApp continuation with the visitor's own question text,
  // only after they have asked something and only if they choose to open it.
  const wa = whatsappUrl(
    siteConfig.whatsappNumber,
    t(dict, 'assistant.waText', { question: text }),
    true,
  );
  if (wa !== null) {
    waLink.href = wa;
    waLink.hidden = false;
  }

  inputEl.value = '';
  statusEl.textContent = t(dict, 'assistant.thinking');
  statusEl.hidden = false;

  let answer = await askCloud();
  if (answer === null) {
    const data = await loadCatalog();
    answer = answerAssistantQuestion(text, lang, dict, data).text;
  }

  history.push({ role: 'assistant', content: answer });
  appendMessage('assistant', answer);
  statusEl.hidden = true;
  statusEl.textContent = '';
}

/** Build the panel once. Safe to call repeatedly and before opening. */
export function initAssistant(): void {
  if (built) return;
  built = true;

  lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
  dict = dictFor(lang);

  dialog = h('dialog', undefined, 'assistant-dialog');
  dialog.id = 'assistant-dialog';
  dialog.setAttribute('aria-label', t(dict, 'assistant.title'));

  const head = h('div', undefined, 'assistant-head');
  const closeBtn = h('button', '×', 'assistant-close');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', t(dict, 'assistant.close'));
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(h('h2', t(dict, 'assistant.title'), 'assistant-title'), closeBtn);

  const disclosure = h(
    'p',
    t(dict, ENDPOINT === '' ? 'assistant.disclosureLocal' : 'assistant.disclosureCloud'),
    'assistant-disclosure',
  );

  messagesEl = h('div', undefined, 'assistant-messages');
  messagesEl.setAttribute('role', 'log');
  messagesEl.setAttribute('aria-live', 'polite');
  messagesEl.setAttribute('aria-label', t(dict, 'assistant.title'));

  const chips = h('div', undefined, 'assistant-chips');
  for (const key of CHIP_KEYS) {
    const chip = h('button', t(dict, key), 'assistant-chip');
    chip.type = 'button';
    chip.addEventListener('click', () => {
      void send(t(dict, key));
    });
    chips.append(chip);
  }

  const form = h('form', undefined, 'assistant-form');
  const label = h('label', t(dict, 'assistant.placeholder'), 'sr-only');
  label.htmlFor = 'assistant-input';
  inputEl = h('input', undefined, 'assistant-input');
  inputEl.id = 'assistant-input';
  inputEl.type = 'text';
  inputEl.name = 'assistant-question';
  inputEl.placeholder = t(dict, 'assistant.placeholder');
  inputEl.autocomplete = 'off';
  inputEl.maxLength = 2000;
  const sendBtn = h('button', t(dict, 'assistant.send'), 'assistant-send');
  sendBtn.type = 'submit';
  form.append(label, inputEl, sendBtn);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send(inputEl.value);
  });

  statusEl = h('p', undefined, 'assistant-status');
  statusEl.hidden = true;
  statusEl.setAttribute('role', 'status');

  waLink = h('a', t(dict, 'assistant.waContinue'), 'assistant-wa');
  waLink.target = '_blank';
  waLink.rel = 'noopener';
  waLink.hidden = true;
  // The anchor carries a plain wa.me href from the start (refined with the
  // visitor's question on first send): an <a> without href fails the
  // crawlable-anchors SEO audit. With no configured number the link is
  // simply not appended.
  const waDigits = siteConfig.whatsappNumber.replace(/\D/g, '');
  const waReady = waDigits.length >= 7;
  if (waReady) waLink.href = `https://wa.me/${waDigits}`;

  dialog.append(head, disclosure, messagesEl, chips, form, statusEl);
  if (waReady) dialog.append(waLink);
  document.body.append(dialog);

  const welcome = t(dict, 'assistant.welcome');
  history.push({ role: 'assistant', content: welcome });
  appendMessage('assistant', welcome);
}

/** Build (once) and open the panel, moving focus to the input. */
export function openAssistant(): void {
  initAssistant();
  if (!dialog.open) dialog.showModal();
  inputEl.focus();
}
