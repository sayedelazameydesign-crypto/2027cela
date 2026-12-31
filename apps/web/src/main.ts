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
import siteConfig from '../site.config.json';

// Public contact values (embedded in the bundle, so they are NOT secrets).
// apps/web/site.config.json is the single source for the static HTML, JSON-LD,
// sitemap/robots output, and these runtime defaults. A VITE_* build variable,
// when present (including explicitly empty), overrides the config value:
// empty disables that channel instead of silently falling back to a default.
const WHATSAPP_NUMBER: string = (
  import.meta.env.VITE_WHATSAPP_NUMBER ?? siteConfig.whatsappNumber
).replace(/\D/g, '');
const CONTACT_EMAIL: string = (import.meta.env.VITE_CONTACT_EMAIL ?? siteConfig.email).trim();

/** Keep static WhatsApp/email anchors in sync with the effective build config. */
function syncStaticContactLinks(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-whatsapp-link]').forEach((a) => {
    if (WHATSAPP_NUMBER.length < 7) {
      a.hidden = true;
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    } else {
      a.href = `https://wa.me/${WHATSAPP_NUMBER}`;
      a.removeAttribute('aria-disabled');
    }
  });
  document.querySelectorAll<HTMLAnchorElement>('[data-contact-email]').forEach((a) => {
    if (!CONTACT_EMAIL) {
      a.hidden = true;
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
    } else {
      a.href = `mailto:${CONTACT_EMAIL}`;
      if (a.textContent.includes('@')) a.textContent = CONTACT_EMAIL;
      a.removeAttribute('aria-disabled');
    }
  });
}
syncStaticContactLinks();

const lang: Lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
const dict: Dict = dictFor(lang);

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

let current: LeadInput | null = null;

function messageVars(lead: LeadInput): Record<string, string> {
  return {
    name: lead.name,
    garment: garmentLabel(lead.garment),
    quantity: lead.quantity,
    neededBy: lead.neededBy === '' ? t(dict, 'order.notSet') : lead.neededBy,
    design: designLabel(lead.designStatus),
    message: lead.message === '' ? t(dict, 'order.notSet') : lead.message,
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
function updateActions(): void {
  const consented = current !== null && consent.checked;
  consentHint.hidden = consent.checked;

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

// ---------- Scroll reveal & service shortcuts ----------
// Progressive enhancement: everything is fully visible without JS. Adding
// .reveal-on here only enables the hidden start state for .reveal items,
// which the observer then animates in (CSS honors prefers-reduced-motion).
const revealEls = document.querySelectorAll<HTMLElement>('.reveal');
if (revealEls.length > 0 && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('reveal-on');
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 },
  );
  revealEls.forEach((node) => io.observe(node));
}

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

// ---------- Header & navigation polish ----------
// Progressive enhancement: the header and all links work without JS; this adds
// the mobile disclosure, a scrolled elevation state, and an active-section cue.
const header = document.querySelector<HTMLElement>('.site-header');
const primaryNav = document.getElementById('primary-nav');
const navToggle = document.querySelector<HTMLButtonElement>('.nav-toggle');

function closeNav(returnFocus = false): void {
  if (!navToggle || !primaryNav) return;
  navToggle.setAttribute('aria-expanded', 'false');
  primaryNav.classList.remove('is-open');
  if (returnFocus) navToggle.focus();
}

navToggle?.addEventListener('click', () => {
  if (!primaryNav) return;
  const isOpen = navToggle.getAttribute('aria-expanded') === 'true';
  navToggle.setAttribute('aria-expanded', String(!isOpen));
  primaryNav.classList.toggle('is-open', !isOpen);
});

primaryNav?.querySelectorAll<HTMLAnchorElement>('a').forEach((link) => {
  link.addEventListener('click', () => closeNav());
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && navToggle?.getAttribute('aria-expanded') === 'true') {
    closeNav(true);
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 900) closeNav();
});

if (header) {
  const updateHeader = (): void => {
    header.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });
}

// Highlight the section currently in view in the desktop/mobile navigation.
const sectionLinks = Array.from(
  document.querySelectorAll<HTMLAnchorElement>('#primary-nav a[href^="#"]'),
);
const watchedSections = sectionLinks
  .map((link) => document.querySelector<HTMLElement>(link.getAttribute('href') ?? ''))
  .filter((node): node is HTMLElement => node !== null);

if (watchedSections.length > 0 && 'IntersectionObserver' in window) {
  const sectionObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = `#${entry.target.id}`;
        sectionLinks.forEach((link) => {
          link.classList.toggle('is-active', link.getAttribute('href') === id);
        });
      }
    },
    { rootMargin: '-25% 0px -60% 0px', threshold: 0 },
  );
  watchedSections.forEach((section) => sectionObserver.observe(section));
}
