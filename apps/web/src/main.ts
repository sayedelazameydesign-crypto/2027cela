import {
  computeQuote,
  InvalidSelectionError,
  pricing,
  SERVICE_IDS,
  type PriceLine,
  type QuoteResult,
  type Selection,
  type ServiceId,
} from './lib/pricing';
import { validateLead, type LeadInput } from './lib/lead';
import { quoteToCsvRows, toCsv, type OkQuote } from './lib/quote';
import { mailtoUrl, whatsappUrl } from './lib/whatsapp';
import { dictFor, t, type Dict, type Lang } from './lib/i18n';

// Public launch contact values (embedded in the bundle, so they are NOT secrets).
// Hosting env vars override these defaults. Keep in sync with .env.example and
// the operator contact block in both privacy pages.
const WHATSAPP_NUMBER: string = import.meta.env.VITE_WHATSAPP_NUMBER || '201126212452';
const CONTACT_EMAIL: string = import.meta.env.VITE_CONTACT_EMAIL || 'sayedelazameydesign@gmail.com';

const lang: Lang = document.documentElement.lang.startsWith('ar') ? 'ar' : 'en';
const dict: Dict = dictFor(lang);
const locale = lang === 'ar' ? 'ar-EG' : 'en-US';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

function money(amount: number, currency: 'USD' | 'EGP'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

const yesNo = (v: boolean): string => (v ? t(dict, 'quote.yes') : t(dict, 'quote.no'));
const serviceLabel = (id: ServiceId): string => t(dict, `service.${id}`);

function lineLabel(line: PriceLine, sel: Selection): string {
  switch (line.key) {
    case 'base':
      return t(dict, 'line.base', { service: serviceLabel(sel.service) });
    case 'extraPages':
      return t(dict, 'line.extraPages', { count: String(line.quantity) });
    case 'extraLanguage':
      return t(dict, 'line.extraLanguage');
    case 'rush':
      return t(dict, 'line.rush');
  }
}

// ---------- Calculator ----------

const serviceSel = el<HTMLSelectElement>('calc-service');
const pagesInput = el<HTMLInputElement>('calc-pages');
const languagesSel = el<HTMLSelectElement>('calc-languages');
const rushInput = el<HTMLInputElement>('calc-rush');
const calcResult = el<HTMLElement>('calc-result');
const calcQuote = el<HTMLAnchorElement>('calc-quote');
const quoteSelection = el<HTMLElement>('quote-selection');
const serviceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-service]'));

function readSelection(): Selection | null {
  const service = serviceSel.value as ServiceId;
  if (!SERVICE_IDS.includes(service)) return null;
  return {
    service,
    pages: Number(pagesInput.value),
    languages: languagesSel.value === '2' ? 2 : 1,
    rush: rushInput.checked,
  };
}

function currentQuote(): { sel: Selection; result: QuoteResult } | null {
  const sel = readSelection();
  if (!sel) return null;
  try {
    return { sel, result: computeQuote(pricing, sel) };
  } catch (err) {
    if (err instanceof InvalidSelectionError) return null;
    throw err;
  }
}

function setCalcActionEnabled(enabled: boolean): void {
  calcQuote.classList.toggle('is-disabled', !enabled);
  calcQuote.setAttribute('aria-disabled', String(!enabled));
}

function renderQuoteSelection(cur: { sel: Selection; result: QuoteResult } | null): void {
  quoteSelection.textContent = '';
  const heading = h('div', undefined, 'quote-selection__heading');
  heading.append(h('span', t(dict, 'quote.selection'), 'quote-selection__label'));

  if (!cur) {
    heading.append(h('span', t(dict, 'quote.selectionEmpty'), 'small'));
    quoteSelection.append(heading);
    return;
  }

  const chips = h('div', undefined, 'quote-selection__chips');
  const addChip = (label: string, value: string): void => {
    const chip = h('span', undefined, 'quote-selection__chip');
    chip.append(h('span', label), h('strong', value));
    chips.append(chip);
  };

  addChip(t(dict, 'quote.service'), serviceLabel(cur.sel.service));
  addChip(t(dict, 'quote.pages'), String(cur.sel.pages));
  addChip(t(dict, 'quote.languages'), String(cur.sel.languages));
  addChip(t(dict, 'quote.rush'), yesNo(cur.sel.rush));
  if (cur.result.status === 'ok') {
    addChip(t(dict, 'calc.resultLabel'), money(cur.result.totalUsd, 'USD'));
    if (cur.result.totalEgp !== null) {
      addChip(t(dict, 'quote.totalEgp'), money(cur.result.totalEgp, 'EGP'));
    }
  }
  quoteSelection.append(heading, chips);
}

function syncServiceCards(selected: string): void {
  for (const button of serviceButtons) {
    const active = button.dataset.service === selected;
    button.classList.toggle('is-selected', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function renderCalc(): void {
  const cur = currentQuote();
  syncServiceCards(serviceSel.value);
  renderQuoteSelection(cur);
  setCalcActionEnabled(cur !== null);
  calcResult.textContent = '';

  if (!cur) {
    calcResult.append(h('p', t(dict, 'calc.invalid'), 'calc-message'));
    return;
  }
  if (cur.result.status === 'unconfirmed') {
    calcResult.append(h('p', t(dict, 'calc.unconfirmed'), 'calc-message'));
    return;
  }

  const r = cur.result;
  const heading = h('div', undefined, 'calc-result__heading');
  heading.append(
    h('span', t(dict, 'calc.resultLabel'), 'calc-result__label'),
    h('strong', money(r.totalUsd, 'USD'), 'calc-result__usd'),
  );
  const egp = h(
    'p',
    r.totalEgp === null
      ? t(dict, 'calc.egpPending')
      : t(dict, 'calc.totalEgp', { egp: money(r.totalEgp, 'EGP') }),
    'calc-result__egp',
  );

  const breakdown = h('div', undefined, 'calc-breakdown');
  breakdown.append(h('h3', t(dict, 'calc.breakdown')));
  const lines = h('dl', undefined, 'calc-lines');
  for (const line of r.lines) {
    const row = h('div', undefined, 'calc-line');
    row.append(h('dt', lineLabel(line, cur.sel)), h('dd', money(line.amountUsd, 'USD')));
    lines.append(row);
  }
  breakdown.append(lines);
  calcResult.append(heading, egp, breakdown);
}

function scrollToId(id: string): void {
  const target = document.getElementById(id);
  if (!target) return;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

// ---------- Quote preview, export, sending ----------

const form = el<HTMLFormElement>('lead-form');
const nameInput = el<HTMLInputElement>('lead-name');
const contactInput = el<HTMLInputElement>('lead-contact');
const messageInput = el<HTMLTextAreaElement>('lead-message');
const leadErrors = el<HTMLElement>('lead-errors');

const dialog = el<HTMLDialogElement>('quote-dialog');
const printArea = el<HTMLElement>('quote-print');
const consent = el<HTMLInputElement>('consent');
const consentHint = el<HTMLElement>('consent-hint');
const btnPrint = el<HTMLButtonElement>('btn-print');
const btnCsv = el<HTMLButtonElement>('btn-csv');
const btnWhatsapp = el<HTMLAnchorElement>('btn-whatsapp');
const btnEmail = el<HTMLAnchorElement>('btn-email');
const btnClose = el<HTMLButtonElement>('btn-close');

let current: { lead: LeadInput; sel: Selection; result: QuoteResult } | null = null;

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

function renderQuote(q: { lead: LeadInput; sel: Selection; result: QuoteResult }): void {
  printArea.textContent = '';
  const { lead, sel, result } = q;
  const date = new Date().toISOString().slice(0, 10);

  const title = h('h2', t(dict, 'quote.title'));
  title.id = 'quote-dialog-title';
  printArea.append(title);

  const meta = h('dl', undefined, 'quote-meta');
  const addMeta = (k: string, v: string): void => {
    meta.append(h('dt', k), h('dd', v));
  };
  addMeta(t(dict, 'quote.client'), lead.name);
  addMeta(t(dict, 'quote.date'), date);
  addMeta(t(dict, 'quote.service'), serviceLabel(sel.service));
  addMeta(t(dict, 'quote.pages'), String(sel.pages));
  addMeta(t(dict, 'quote.languages'), String(sel.languages));
  addMeta(t(dict, 'quote.rush'), yesNo(sel.rush));
  printArea.append(meta);

  if (result.status === 'unconfirmed') {
    printArea.append(h('p', t(dict, 'quote.pendingNotice'), 'notice'));
  } else {
    const table = h('table');
    const thead = h('thead');
    const headRow = h('tr');
    headRow.append(
      h('th', t(dict, 'quote.item')),
      h('th', t(dict, 'quote.quantity')),
      h('th', t(dict, 'quote.amount')),
    );
    thead.append(headRow);
    table.append(thead);
    const tbody = h('tbody');
    for (const line of result.lines) {
      const tr = h('tr');
      tr.append(
        h('td', lineLabel(line, sel)),
        h('td', String(line.quantity)),
        h('td', money(line.amountUsd, 'USD')),
      );
      tbody.append(tr);
    }
    table.append(tbody);
    const tfoot = h('tfoot');
    const totalRow = h('tr');
    totalRow.append(
      h('th', t(dict, 'quote.totalUsd')),
      h('td', ''),
      h('th', money(result.totalUsd, 'USD')),
    );
    tfoot.append(totalRow);
    if (result.totalEgp !== null) {
      const egpRow = h('tr');
      egpRow.append(
        h('th', t(dict, 'quote.totalEgp')),
        h('td', ''),
        h('th', money(result.totalEgp, 'EGP')),
      );
      tfoot.append(egpRow);
    }
    table.append(tfoot);
    const wrap = h('div', undefined, 'table-wrap');
    wrap.append(table);
    printArea.append(wrap);
  }

  if (lead.message) {
    printArea.append(h('h3', t(dict, 'quote.notes')), h('p', lead.message));
  }
  printArea.append(h('p', t(dict, 'quote.disclaimer'), 'disclaimer'));
}

function messageText(q: { lead: LeadInput; sel: Selection; result: QuoteResult }): string {
  const total =
    q.result.status === 'ok' ? money(q.result.totalUsd, 'USD') : t(dict, 'quote.pending');
  const vars = {
    name: q.lead.name,
    service: serviceLabel(q.sel.service),
    pages: String(q.sel.pages),
    languages: String(q.sel.languages),
    rush: yesNo(q.sel.rush),
    total,
  };
  return t(dict, 'wa.text', vars);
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

/** Sending needs consent and confirmed prices. CSV needs confirmed prices only. */
function updateActions(): void {
  const confirmed = current !== null && current.result.status === 'ok';
  const consented = confirmed && consent.checked;

  btnCsv.disabled = !confirmed;
  consentHint.hidden = consent.checked;

  btnWhatsapp.hidden = WHATSAPP_NUMBER === '';
  if (current && consented) {
    setLink(btnWhatsapp, whatsappUrl(WHATSAPP_NUMBER, messageText(current), true));
  } else {
    setLink(btnWhatsapp, null);
  }

  btnEmail.hidden = CONTACT_EMAIL === '';
  if (current && consented) {
    const vars = {
      name: current.lead.name,
      service: serviceLabel(current.sel.service),
      pages: String(current.sel.pages),
      languages: String(current.sel.languages),
      rush: yesNo(current.sel.rush),
      total: money((current.result as OkQuote).totalUsd, 'USD'),
    };
    setLink(
      btnEmail,
      mailtoUrl(
        CONTACT_EMAIL,
        t(dict, 'mail.subject', { service: vars.service }),
        t(dict, 'mail.body', vars),
        true,
      ),
    );
  } else {
    setLink(btnEmail, null);
  }
}

function openPreview(lead: LeadInput): void {
  const cur = currentQuote();
  if (!cur) {
    leadErrors.textContent = t(dict, 'calc.invalid');
    return;
  }
  current = { lead, ...cur };
  renderQuote(current);
  consent.checked = false;
  updateActions();
  dialog.showModal();
}

function downloadCsv(): void {
  if (!current || current.result.status !== 'ok') return;
  const sel = current.sel;
  const rows = quoteToCsvRows(current.result, (line) => lineLabel(line, sel), {
    item: t(dict, 'quote.item'),
    quantity: t(dict, 'quote.quantity'),
    amount: t(dict, 'quote.amount'),
    totalUsd: t(dict, 'quote.totalUsd'),
    totalEgp: t(dict, 'quote.totalEgp'),
  });
  // BOM so spreadsheet apps read Arabic text correctly.
  const blob = new Blob(['\uFEFF', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `quote-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Wiring ----------

serviceSel.addEventListener('change', renderCalc);
pagesInput.addEventListener('input', renderCalc);
languagesSel.addEventListener('change', renderCalc);
rushInput.addEventListener('change', renderCalc);

for (const button of serviceButtons) {
  button.addEventListener('click', () => {
    const service = button.dataset.service;
    if (!service || !SERVICE_IDS.includes(service as ServiceId)) return;
    serviceSel.value = service;
    renderCalc();
    scrollToId('calculator');
    serviceSel.focus({ preventScroll: true });
  });
}

calcQuote.addEventListener('click', (event) => {
  event.preventDefault();
  if (!currentQuote()) return;
  scrollToId('quote');
  nameInput.focus({ preventScroll: true });
});

renderCalc();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const result = validateLead({
    name: nameInput.value,
    contact: contactInput.value,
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
btnCsv.addEventListener('click', downloadCsv);
btnClose.addEventListener('click', () => dialog.close());
