import { validateLead, type DesignStatusId, type GarmentId, type LeadInput } from './lib/lead';
import { mailtoUrl, whatsappUrl } from './lib/whatsapp';
import { dictFor, t, type Dict, type Lang } from './lib/i18n';

// Public contact values (embedded in the bundle, so they are NOT secrets).
// Hosting env vars override these defaults. Keep in sync with .env.example and
// the operator contact block in both privacy pages.
const WHATSAPP_NUMBER: string = import.meta.env.VITE_WHATSAPP_NUMBER || '201126212452';
const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL || 'sayedelazameydesign@gmail.com';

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
    leadErrors.textContent = Object.values(result.errors)
      .filter((key): key is string => typeof key === 'string')
      .map((key) => t(dict, key))
      .join(' ');
    return;
  }
  leadErrors.textContent = '';
  openPreview(result.value);
});

consent.addEventListener('change', updateActions);
btnPrint.addEventListener('click', () => window.print());
btnClose.addEventListener('click', () => dialog.close());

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

// Service cards can preselect the garment type in the quote form.
document.querySelectorAll<HTMLAnchorElement>('[data-garment-set]').forEach((link) => {
  link.addEventListener('click', () => {
    const value = link.dataset.garmentSet;
    if (value) garmentInput.value = value;
  });
});
