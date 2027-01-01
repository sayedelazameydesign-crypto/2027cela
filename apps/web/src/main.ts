// Fonts are self-hosted woff2 subsets under public/fonts/ (see the
// @font-face block at the top of styles.css): no third-party requests,
// no tracking, and unicode-range subsets ensure only the relevant
// Arabic or Latin files load. The page heads preload the critical
// subsets so first paint already uses the real fonts (no CLS shift).

import {
  validateLead,
  localTodayISODate,
  type DesignStatusId,
  type GarmentId,
  type LeadInput,
} from './lib/lead';
import { MAX_SUGGESTIONS, recommendTechniques } from './lib/advisor';
import { mailtoUrl, whatsappUrl } from './lib/whatsapp';
import { dictFor, t, type Dict, type Lang } from './lib/i18n';
import { requestSource } from './lib/source';
import { postQuote, quotePayload } from './lib/submit';
import { CONTACT_EMAIL, initChrome, WHATSAPP_NUMBER } from './chrome';

// Shared header/reveal/contact behaviour — the same module the sub-pages load.
// It initializes itself on import; this call keeps the intent explicit and is
// a no-op when the module already ran. The effective contact values live with
// it, so the form and the static anchors can never disagree about a disabled
// channel.
initChrome();

const lang: Lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
const dict: Dict = dictFor(lang);

// The page the request came from, carried in the `?from=` link the visitor
// followed (see lib/source.ts). It travels inside the summary the visitor
// sends themselves — no cookies, no storage, no analytics — so the operator
// can count which page produced each enquiry.
const source = requestSource(window.location.search, window.location.pathname);

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text; // textContent: never innerHTML with user input
  if (className) node.className = className;
  return node;
}

const garmentLabel = (id: string): string => t(dict, `garment.${id as GarmentId}`);
const designLabel = (id: string): string => t(dict, `design.${id as DesignStatusId}`);

// ---------- Request form, preview, and manual sending ----------

const form = el<HTMLFormElement>('lead-form');
const nameInput = el<HTMLInputElement>('lead-name');
const contactInput = el<HTMLInputElement>('lead-contact');
const garmentInput = el<HTMLSelectElement>('lead-garment');
const quantityInput = el<HTMLInputElement>('lead-quantity');
const neededByInput = el<HTMLInputElement>('lead-needed');
const designInput = el<HTMLSelectElement>('lead-design');
const messageInput = el<HTMLTextAreaElement>('lead-message');
const leadErrors = el<HTMLElement>('lead-errors');

// Per-field errors: each invalid field shows its own message, is marked with
// aria-invalid, and is linked via aria-describedby. The visually hidden
// #lead-errors summary (role="alert") announces the full list; focus then
// moves to the first invalid field.
const FIELD_ORDER = [
  'name',
  'contact',
  'garment',
  'quantity',
  'neededBy',
  'designStatus',
  'message',
] as const;
type FormField = (typeof FIELD_ORDER)[number];

const fieldInputs: Record<FormField, HTMLElement> = {
  name: nameInput,
  contact: contactInput,
  garment: garmentInput,
  quantity: quantityInput,
  neededBy: neededByInput,
  designStatus: designInput,
  message: messageInput,
};
const fieldErrorEls: Record<FormField, HTMLElement> = {
  name: el('err-name'),
  contact: el('err-contact'),
  garment: el('err-garment'),
  quantity: el('err-quantity'),
  neededBy: el('err-needed'),
  designStatus: el('err-design'),
  message: el('err-message'),
};
const originalDescribedBy = new Map<FormField, string | null>(
  FIELD_ORDER.map((field) => [field, fieldInputs[field].getAttribute('aria-describedby')]),
);

function showFieldError(field: FormField, message: string): void {
  const input = fieldInputs[field];
  const errorEl = fieldErrorEls[field];
  errorEl.textContent = message;
  errorEl.hidden = false;
  input.setAttribute('aria-invalid', 'true');
  const hint = originalDescribedBy.get(field);
  input.setAttribute('aria-describedby', hint ? `${hint} ${errorEl.id}` : errorEl.id);
}

function clearFieldError(field: FormField): void {
  const input = fieldInputs[field];
  const errorEl = fieldErrorEls[field];
  errorEl.textContent = '';
  errorEl.hidden = true;
  input.removeAttribute('aria-invalid');
  const hint = originalDescribedBy.get(field);
  if (hint) input.setAttribute('aria-describedby', hint);
  else input.removeAttribute('aria-describedby');
  leadErrors.textContent = '';
}

// The date picker itself blocks past dates; validateLead enforces the same
// rule for anything typed or pasted.
neededByInput.min = localTodayISODate();
FIELD_ORDER.forEach((field) => {
  const input = fieldInputs[field];
  input.addEventListener('input', () => clearFieldError(field));
  input.addEventListener('change', () => clearFieldError(field));
});

// ---------- Technique advisor (progressive enhancement) ----------
// Pure guidance only: which print techniques usually fit the chosen garment
// and quantity. No prices, no minimum quantities — the technique is confirmed
// in the quote, like every other order detail. Renders only when JS runs;
// without JS the form works exactly as before.
const advisorBox = document.getElementById('lead-advisor');

function renderAdvisor(): void {
  if (!advisorBox) return;
  advisorBox.textContent = '';
  const result = recommendTechniques({
    garment: garmentInput.value as GarmentId,
    quantity: quantityInput.value,
    designStatus: designInput.value as DesignStatusId,
  });
  if (result.techniques.length === 0) {
    if (result.noteKey) advisorBox.append(h('p', t(dict, result.noteKey), 'advisor-note'));
    return;
  }
  advisorBox.append(h('p', t(dict, 'advisor.heading'), 'advisor-heading'));
  const list = h('ul', undefined, 'advisor-list');
  for (const id of result.techniques.slice(0, MAX_SUGGESTIONS)) {
    list.append(
      h('li', `${t(dict, `technique.${id}`)} — ${t(dict, `technique.${id}.why`)}`, 'advisor-item'),
    );
  }
  advisorBox.append(list);
  if (result.noteKey) advisorBox.append(h('p', t(dict, result.noteKey), 'advisor-note'));
  advisorBox.append(h('p', t(dict, 'advisor.disclaimer'), 'advisor-note advisor-disclaimer'));
}

for (const input of [garmentInput, quantityInput, designInput]) {
  input.addEventListener('input', renderAdvisor);
  input.addEventListener('change', renderAdvisor);
}
renderAdvisor();

const dialog = el<HTMLDialogElement>('quote-dialog');
// The dialog's accessible name is the summary title, in the visitor's language.
dialog.setAttribute('aria-label', t(dict, 'order.title'));
const printArea = el<HTMLElement>('quote-print');
const consent = el<HTMLInputElement>('consent');
const consentHint = el<HTMLElement>('consent-hint');
const btnPrint = el<HTMLButtonElement>('btn-print');
const btnWhatsapp = el<HTMLAnchorElement>('btn-whatsapp');
const btnEmail = el<HTMLAnchorElement>('btn-email');
const btnClose = el<HTMLButtonElement>('btn-close');
const btnCopy = el<HTMLButtonElement>('btn-copy');
const copyStatus = el<HTMLElement>('copy-status');
const btnSend = el<HTMLButtonElement>('btn-send');
const sendStatus = el<HTMLElement>('send-status');
const honeypot = el<HTMLInputElement>('lead-website');

// The backend that stores a submitted request. It ships as a <meta> tag so the
// same build can be pointed at another endpoint (or have it removed, which
// leaves the preview + WhatsApp/email flow working on its own).
const QUOTE_ENDPOINT =
  document.querySelector('meta[name="quote-endpoint"]')?.getAttribute('content')?.trim() ?? '';

let current: LeadInput | null = null;
/** idle → sending → sent | failed; a new preview resets it to idle. */
let sendState: 'idle' | 'sending' | 'sent' | 'failed' = 'idle';

function messageVars(lead: LeadInput): Record<string, string> {
  return {
    name: lead.name,
    garment: garmentLabel(lead.garment),
    quantity: lead.quantity,
    neededBy: lead.neededBy === '' ? t(dict, 'order.notSet') : lead.neededBy,
    design: designLabel(lead.designStatus),
    message: lead.message === '' ? t(dict, 'order.notSet') : lead.message,
    source,
  };
}

function renderPreview(lead: LeadInput): void {
  printArea.textContent = '';
  printArea.append(h('h2', t(dict, 'order.title')));

  const meta = h('dl', undefined, 'quote-meta');
  const addMeta = (k: string, v: string): void => {
    meta.append(h('dt', k), h('dd', v));
  };
  addMeta(t(dict, 'order.name'), lead.name);
  addMeta(t(dict, 'order.contact'), lead.contact);
  addMeta(t(dict, 'order.garment'), garmentLabel(lead.garment));
  addMeta(t(dict, 'order.quantity'), lead.quantity);
  addMeta(
    t(dict, 'order.neededBy'),
    lead.neededBy === '' ? t(dict, 'order.notSet') : lead.neededBy,
  );
  addMeta(t(dict, 'order.design'), designLabel(lead.designStatus));
  addMeta(t(dict, 'order.source'), source);
  printArea.append(meta);

  if (lead.message !== '') {
    printArea.append(h('h3', t(dict, 'order.notes')), h('p', lead.message));
  }
  printArea.append(h('p', t(dict, 'order.disclaimer'), 'disclaimer'));
  printArea.append(h('p', t(dict, 'order.attachHint'), 'small'));
}

function setLink(a: HTMLAnchorElement, href: string | null): void {
  if (href) {
    a.href = href;
    a.removeAttribute('aria-disabled');
    a.classList.remove('is-disabled');
  } else {
    a.removeAttribute('href');
    a.setAttribute('aria-disabled', 'true');
    a.classList.add('is-disabled');
  }
}

/** Sending needs the visitor's consent; the visitor presses send themselves. */
function setSendStatus(message: string, kind: 'ok' | 'error' | ''): void {
  sendStatus.textContent = message;
  sendStatus.hidden = message === '';
  sendStatus.classList.toggle('is-ok', kind === 'ok');
  sendStatus.classList.toggle('is-error', kind === 'error');
}

function updateActions(): void {
  const consented = current !== null && consent.checked;
  consentHint.hidden = consent.checked;

  // The direct send needs consent, a valid preview, and no send in flight.
  const canSend = consented && sendState !== 'sending' && sendState !== 'sent';
  btnSend.disabled = !canSend;
  btnSend.setAttribute('aria-disabled', String(!canSend));
  btnSend.textContent =
    sendState === 'sent'
      ? t(dict, 'send.sent')
      : sendState === 'sending'
        ? t(dict, 'send.sending')
        : t(dict, 'send.button');

  btnWhatsapp.hidden = WHATSAPP_NUMBER === '';
  if (current && consented) {
    setLink(
      btnWhatsapp,
      whatsappUrl(WHATSAPP_NUMBER, t(dict, 'wa.text', messageVars(current)), true),
    );
  } else {
    setLink(btnWhatsapp, null);
  }

  btnEmail.hidden = CONTACT_EMAIL === '';
  if (current && consented) {
    const vars = messageVars(current);
    setLink(
      btnEmail,
      mailtoUrl(
        CONTACT_EMAIL,
        t(dict, 'mail.subject', { garment: vars.garment ?? '' }),
        t(dict, 'mail.body', vars),
        true,
      ),
    );
  } else {
    setLink(btnEmail, null);
  }
}

function openPreview(lead: LeadInput): void {
  current = lead;
  renderPreview(lead);
  consent.checked = false;
  copyStatus.textContent = '';
  copyStatus.hidden = true;
  // A new preview is a new request: forget the previous send result.
  sendState = 'idle';
  setSendStatus('', '');
  updateActions();
  dialog.showModal();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const result = validateLead({
    name: nameInput.value,
    contact: contactInput.value,
    garment: garmentInput.value,
    quantity: quantityInput.value,
    neededBy: neededByInput.value,
    designStatus: designInput.value,
    message: messageInput.value,
  });
  if (!result.ok) {
    const invalid = FIELD_ORDER.flatMap((field) => {
      const key = result.errors[field];
      return key ? [{ field, key }] : [];
    });
    for (const { field, key } of invalid) showFieldError(field, t(dict, key));
    leadErrors.textContent = invalid.map(({ key }) => t(dict, key)).join(' ');
    const first = invalid[0];
    if (first) fieldInputs[first.field].focus();
    return;
  }
  FIELD_ORDER.forEach(clearFieldError);
  openPreview(result.value);
});

consent.addEventListener('change', updateActions);
btnPrint.addEventListener('click', () => window.print());
btnClose.addEventListener('click', () => dialog.close());

/**
 * Fallback for visitors who cannot use the WhatsApp/email links: copy the
 * request summary to the clipboard so it can be pasted anywhere. Copying is
 * local-only and user-triggered — nothing is stored or sent automatically
 * (see the privacy pages), and no consent is needed because no data leaves
 * the device until the visitor pastes and sends it themselves.
 */
function summaryText(lead: LeadInput): string {
  const vars = messageVars(lead);
  const subject = t(dict, 'mail.subject', { garment: vars.garment ?? '' });
  return `${subject}\n\n${t(dict, 'wa.text', vars)}`;
}

async function copySummary(): Promise<void> {
  if (!current) return;
  const text = summaryText(current);
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    // Clipboard API unavailable or denied; use the textarea fallback below.
  }
  if (!copied) {
    // Fallback for contexts where the async Clipboard API is unavailable.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      // Manual copy remains possible: the summary text is on screen.
    }
    area.remove();
  }
  copyStatus.textContent = t(dict, copied ? 'wa.copied' : 'wa.copyFailed');
  copyStatus.hidden = false;
}

btnCopy.addEventListener('click', () => {
  void copySummary();
});

/**
 * Send the previewed request straight to the backend. The server re-validates
 * every field (and the page tag) before storing anything; its answer drives
 * the status line, so the visitor always learns what happened — and the
 * WhatsApp/email links stay available whatever the outcome.
 */
async function sendRequest(): Promise<void> {
  if (current === null || !consent.checked || sendState === 'sending') return;
  sendState = 'sending';
  setSendStatus(t(dict, 'send.sending'), '');
  updateActions();
  const result = await postQuote(
    QUOTE_ENDPOINT,
    quotePayload(current, {
      sourceLabel: source,
      locale: lang,
      honeypot: honeypot.value,
    }),
  );
  if (result.status === 'ok') {
    sendState = 'sent';
    setSendStatus(
      result.id === null
        ? t(dict, 'send.successNoRef')
        : t(dict, 'send.success', { ref: result.id.slice(0, 8) }),
      'ok',
    );
  } else {
    sendState = 'failed';
    setSendStatus(
      result.status === 'invalid' ? t(dict, 'send.invalid') : t(dict, 'send.error'),
      'error',
    );
  }
  updateActions();
}

btnSend.addEventListener('click', () => {
  void sendRequest();
});

// ---------- Work gallery: garment filters & image lightbox ----------
// Progressive enhancement: without JS every work card stays visible and the
// images are plain <picture> elements inside inert buttons. Filtering uses
// aria-pressed toggle buttons plus a polite live-region count; the lightbox
// is a native <dialog>, so Esc, focus trapping, and focus return on close
// come from the platform.
const workFilterButtons = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
const workCards = document.querySelectorAll<HTMLElement>('.work-card[data-category]');
const workStatus = document.getElementById('work-status');

function applyWorkFilter(category: string): void {
  let shown = 0;
  workCards.forEach((card) => {
    const match = category === 'all' || card.dataset.category === category;
    card.hidden = !match;
    if (match) shown += 1;
  });
  workFilterButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.filter === category));
  });
  if (workStatus) {
    workStatus.textContent = t(dict, 'gallery.count', {
      n: String(shown),
      total: String(workCards.length),
    });
  }
}

if (workFilterButtons.length > 0 && workCards.length > 0) {
  workFilterButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyWorkFilter(btn.dataset.filter ?? 'all'));
  });
  applyWorkFilter('all');
}

const workDialog = document.getElementById('work-dialog') as HTMLDialogElement | null;
if (workDialog) {
  const workDialogImg = workDialog.querySelector<HTMLImageElement>('#work-dialog-img');
  const workDialogTitle = workDialog.querySelector<HTMLElement>('#work-dialog-title');
  const workDialogTag = workDialog.querySelector<HTMLElement>('#work-dialog-tag');
  const workDialogDesc = workDialog.querySelector<HTMLElement>('#work-dialog-desc');
  const workDialogClose = workDialog.querySelector<HTMLButtonElement>('#work-dialog-close');
  document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.work-card');
      const img = btn.querySelector('img');
      if (!card || !img || !workDialogImg || !workDialogTitle || !workDialogTag) return;
      workDialogImg.src = img.currentSrc || img.src;
      workDialogImg.alt = img.alt;
      workDialogTitle.textContent = card.querySelector('h3')?.textContent ?? '';
      workDialogTag.textContent = card.querySelector('.work-tag')?.textContent ?? '';
      // The card's description paragraph (the only non-tag <p>) joins the
      // zoomed view so the idea behind the piece travels with the image.
      if (workDialogDesc) {
        workDialogDesc.textContent = card.querySelector('p:not(.work-tag)')?.textContent ?? '';
      }
      workDialog.showModal();
    });
  });
  workDialogClose?.addEventListener('click', () => workDialog.close());
}

// Service cards can preselect the garment type in the quote form.
document.querySelectorAll<HTMLAnchorElement>('[data-garment-set]').forEach((link) => {
  link.addEventListener('click', () => {
    const value = link.dataset.garmentSet;
    if (value) garmentInput.value = value;
  });
});
