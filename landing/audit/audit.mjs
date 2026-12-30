/**
 * Reproducible DOM audit for ../celia-pro.html (the CELIA.PRO landing preview).
 *
 * Run:  cd landing/audit && npm ci && npm test
 *       (dependencies come from the committed package-lock.json — exact,
 *        reproducible install including transitive deps)
 *
 * This is a manual audit script, NOT part of the vitest suite or CI (no jsdom
 * in the repo toolchain). It loads the page file directly — no server and no
 * image subresources needed — executes its inline script in jsdom, and drives
 * the real controls: language toggle (AR RTL <-> EN LTR), service-card
 * preselect, form validation, consent gating, and the generated
 * WhatsApp/mailto links. Links are INSPECTED ONLY: nothing is navigated to,
 * clicked through, or sent, so no real messages are ever produced.
 *
 * Exit code 0 = all checks passed, 1 = at least one failure.
 */
/* global URL, console, setTimeout */
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import jsdom from 'jsdom';

const { JSDOM } = jsdom;
const pagePath = fileURLToPath(new URL('../celia-pro.html', import.meta.url));
const html = readFileSync(pagePath, 'utf8');

const dom = new JSDOM(html, {
  url: 'http://127.0.0.1/landing/celia-pro.html',
  runScripts: 'dangerously',
  // No subresource loading: images are irrelevant to these DOM assertions.
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
await new Promise((resolve) => setTimeout(resolve, 400));

let pass = 0;
let fail = 0;
function check(name, condition, extra = '') {
  if (condition) {
    pass++;
    console.log(`PASS  ${name}${extra ? ` — ${extra}` : ''}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${extra ? ` — ${extra}` : ''}`);
  }
}
const q = (selector) => document.querySelector(selector);
const submit = () =>
  q('#lead-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
const waText = () =>
  decodeURIComponent((q('#btn-whatsapp').getAttribute('href') || '').split('?text=')[1] || '');
const mailHref = () => q('#btn-email').getAttribute('href') || '';
const mailBody = () => decodeURIComponent(mailHref().split('&body=')[1] || '');
const fillValid = (contact) => {
  q('#lead-name').value = 'Audit Tester';
  q('#lead-contact').value = contact;
  q('#lead-service').value = 'screen';
  q('#lead-garment').value = 'tshirt';
  q('#lead-quantity').value = '50';
  q('#lead-design').value = 'ready';
  q('#lead-message').value = 'Front and back print please';
};

// ---------- initial state: Arabic RTL ----------
check('initial lang=ar', document.documentElement.lang === 'ar');
check('initial dir=rtl', document.documentElement.dir === 'rtl');
check(
  'initial title Arabic',
  /CELIA\.PRO/.test(document.title) && /طباعة/.test(document.title),
  document.title,
);
check('initial H1 Arabic', /تصميم وطباعة/.test(q('h1').textContent));
check('toggle offers English', q('#lang-toggle').textContent.trim() === 'English');
check('hero img alt Arabic', /تيشيرت أوفر سايز/.test(q('.hero-main-img').alt));
check(
  'phone label AR says international format preferred (not required)',
  /يُفضَّل/.test(q('[data-i18n="f.contact"]').textContent),
);

// ---------- switch to English LTR and back ----------
q('#lang-toggle').click();
check(
  'after toggle lang=en dir=ltr',
  document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr',
);
check('title English', /Garment Printing/.test(document.title), document.title);
check('H1 English', /Garment design and printing/.test(q('h1').textContent));
check('toggle offers Arabic', q('#lang-toggle').textContent.trim() === 'العربية');
check('quantity placeholder EN', q('#lead-quantity').placeholder === 'For example: 50');
check(
  'phone label EN says international format preferred (not required)',
  /preferred/.test(q('[data-i18n="f.contact"]').textContent),
);
check(
  'attach-step hint EN present in dialog',
  /cannot attach files automatically/.test(document.body.textContent),
);
q('#lang-toggle').click();
check(
  'toggle back lang=ar dir=rtl',
  document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl',
);

// ---------- service card preselects the form ----------
document.querySelector('[data-service-set="dtf"]').click();
check('DTF card preselects service=dtf', q('#lead-service').value === 'dtf');

// ---------- invalid submit: errors shown, dialog stays closed ----------
submit();
check('invalid submit shows errors', q('#lead-errors').textContent.trim().length > 0);
check('dialog closed after invalid submit', !q('#quote-dialog').hasAttribute('open'));

// ---------- valid submit by email contact ----------
fillValid('audit@example.com');
submit();
check('dialog opens after valid submit', q('#quote-dialog').hasAttribute('open'));
const summaryAr = q('#quote-print').textContent;
check('summary has name', summaryAr.includes('Audit Tester'));
check('summary has garment label (AR)', summaryAr.includes('تيشيرتات'));
check('summary has quantity', summaryAr.includes('50'));
check('summary has attach hint', /لا تُرفع ملفات هنا/.test(summaryAr));

// consent gating: no href before consent, buttons visible-but-disabled
check('before consent: WhatsApp link has NO href', !q('#btn-whatsapp').hasAttribute('href'));
check('before consent: email link has NO href', !q('#btn-email').hasAttribute('href'));
check(
  'before consent: send buttons un-hidden but disabled',
  q('#btn-whatsapp').hidden === false &&
    q('#btn-email').hidden === false &&
    q('#btn-whatsapp').getAttribute('aria-disabled') === 'true',
);
const consent = q('#consent');
consent.checked = true;
consent.dispatchEvent(new window.Event('change', { bubbles: true }));
check(
  'after consent: WhatsApp href is wa.me link',
  (q('#btn-whatsapp').getAttribute('href') || '').startsWith('https://wa.me/201126212452?text='),
);
check(
  'WhatsApp text (AR) has fields',
  waText().includes('Audit Tester') && waText().includes('تيشيرتات') && waText().includes('50'),
);
check(
  'after consent: email href is mailto to site email',
  mailHref().startsWith('mailto:sayedelazameydesign@gmail.com?subject='),
);
check(
  'email body (AR) has fields',
  /^مرحبًا CELIA\.PRO/.test(mailBody()) && mailBody().includes('الاسم: Audit Tester'),
);
check(
  'after consent: send buttons actually visible (hidden removed)',
  q('#btn-whatsapp').hidden === false &&
    q('#btn-email').hidden === false &&
    q('#btn-whatsapp').getAttribute('aria-disabled') === null,
);

// ---------- regression (review P2): language switch must rebuild send links ----------
q('#lang-toggle').click(); // AR -> EN while dialog open and consent given
check('consent preserved across language switch', q('#consent').checked === true);
check(
  'summary re-rendered in English',
  q('#quote-print').textContent.includes('Audit Tester') &&
    /T-shirts/.test(q('#quote-print').textContent),
);
check(
  'WhatsApp link rebuilt in English (no stale AR text)',
  /^Hello CELIA\.PRO/.test(waText()),
  waText().split('\n')[0],
);
check(
  'email subject rebuilt in English',
  decodeURIComponent(mailHref().split('?subject=')[1].split('&')[0]) === 'Quote request — T-shirts',
);
check(
  'email body rebuilt in English (no stale AR text)',
  /^Hello CELIA\.PRO/.test(mailBody()) &&
    mailBody().includes('Name: Audit Tester') &&
    !mailBody().includes('الاسم:'),
  mailBody().split('\n')[0],
);
q('#lang-toggle').click(); // EN -> AR
check(
  'WhatsApp link rebuilt back in Arabic',
  /^مرحبًا CELIA\.PRO/.test(waText()),
  waText().split('\n')[0],
);
check(
  'email body rebuilt back in Arabic',
  /^مرحبًا CELIA\.PRO/.test(mailBody()) && mailBody().includes('الاسم: Audit Tester'),
);

// ---------- regression (review P3): local phone accepted, label stays truthful ----------
q('#quote-dialog').removeAttribute('open');
fillValid('01126212452'); // Egyptian local format, no country code
submit();
check(
  'local phone (no country code) accepted as contact',
  q('#quote-dialog').hasAttribute('open') && q('#lead-errors').textContent === '',
);
q('#quote-dialog').removeAttribute('open');
fillValid('not-a-phone');
submit();
check(
  'invalid contact rejected with error',
  q('#lead-errors').textContent.includes('بريد إلكتروني صحيح أو رقم هاتف صحيح') &&
    !q('#quote-dialog').hasAttribute('open'),
);

// ---------- XSS safety: user input rendered as inert text ----------
fillValid('audit@example.com');
q('#lead-message').value = '<img src=x onerror=alert(1)>';
submit();
check(
  'XSS payload rendered as inert text (no <img> node)',
  !q('#quote-print').querySelector('img'),
);
check('payload visible as literal text', q('#quote-print').textContent.includes('<img src=x'));

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
window.close();
process.exit(fail ? 1 : 0);
