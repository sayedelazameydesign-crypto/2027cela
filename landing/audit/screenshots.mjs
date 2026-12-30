/* global console, setTimeout, document, window */
/**
 * TEMPORARY screenshot script (removed after the visual pass).
 * Captures the CELIA.PRO preview at the agreed viewport widths, in Arabic
 * and English: hero, work gallery, and the quote dialog — plus a scripted
 * horizontal-overflow measurement for every combination. Each capture is
 * isolated in try/catch so one failure never loses the rest; progress is
 * written to summary.json incrementally.
 * Output: $SHOT_DIR (default ./visual-check-output) as PNG files + summary.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import puppeteer from 'puppeteer';

const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:8000/landing/celia-pro.html';
const OUT = process.env.SHOT_DIR || 'visual-check-output';
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { w: 360, h: 740, name: '360' },
  { w: 390, h: 844, name: '390' },
  { w: 768, h: 1024, name: '768' },
  { w: 1366, h: 768, name: '1366' },
  { w: 1440, h: 900, name: '1440' },
];
const LANGS = ['ar', 'en'];

const summary = [];
function saveSummary(extra) {
  const payload = extra ? { ...extra, summary } : { summary };
  writeFileSync(`${OUT}/summary.json`, JSON.stringify(payload, null, 2));
}

let browser;
try {
  browser = await puppeteer.launch({
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--hide-scrollbars'],
  });
} catch (error) {
  saveSummary({ fatal: `launch failed: ${error.message}` });
  console.error('LAUNCH FAILED', error);
  process.exit(1);
}

async function openPage(vp, lang) {
  const page = await browser.newPage();
  await page.setViewport({
    width: vp.w,
    height: vp.h,
    deviceScaleFactor: 1,
    // 768px is captured as a desktop-class viewport: mobile emulation at
    // exactly 768 distorted the visual viewport in the first pass.
    isMobile: vp.w <= 390,
    hasTouch: vp.w <= 390,
  });
  await page.goto(BASE, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('h1', { timeout: 15000 });
  if (lang === 'en') await page.click('#lang-toggle');
  await new Promise((r) => setTimeout(r, 800));
  return page;
}

async function overflow(page) {
  return page.evaluate(() => {
    const offenders = [];
    document.querySelectorAll('body *').forEach((el) => {
      if (el.closest('.strip')) return; // marquee track is clipped by design
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1)) {
        offenders.push({
          tag: el.tagName,
          cls: String(el.className || '').slice(0, 60),
          left: Math.round(r.left),
          right: Math.round(r.right),
          width: Math.round(r.width),
        });
      }
    });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      offenders: offenders.slice(0, 8),
    };
  });
}

for (const lang of LANGS) {
  for (const vp of VIEWPORTS) {
    const tag = `${lang}-${vp.name}x${vp.h}`;
    let page;
    try {
      // --- hero + gallery (same page load) ---
      page = await openPage(vp, lang);
      let ov = await overflow(page);
      await page.screenshot({ path: `${OUT}/hero-${tag}.png` });
      summary.push({
        shot: `hero-${tag}.png`,
        ...ov,
        overflowX: ov.scrollWidth > ov.innerWidth + 1,
      });

      await page.evaluate(() => {
        document.querySelector('#work').scrollIntoView({ behavior: 'instant', block: 'start' });
      });
      await new Promise((r) => setTimeout(r, 1000));
      ov = await overflow(page);
      await page.screenshot({ path: `${OUT}/work-${tag}.png` });
      summary.push({
        shot: `work-${tag}.png`,
        ...ov,
        overflowX: ov.scrollWidth > ov.innerWidth + 1,
      });
      await page.close();
      page = undefined;

      // --- quote dialog (fresh load) ---
      page = await openPage(vp, lang);
      await page.evaluate(() => {
        document.querySelector('#quote').scrollIntoView({ behavior: 'instant' });
      });
      await page.type('#lead-name', 'Audit Tester');
      await page.type('#lead-contact', 'audit@example.com');
      await page.select('#lead-service', 'screen');
      await page.select('#lead-garment', 'tshirt');
      await page.type('#lead-quantity', '50');
      await page.select('#lead-design', 'ready');
      // requestSubmit (not a click) so the fixed mobile CTA bar can never
      // intercept the tap on the submit button at smaller heights.
      await page.evaluate(() => document.querySelector('#lead-form').requestSubmit());
      await page.waitForSelector('#quote-dialog[open]', { timeout: 8000 });
      await page.click('#consent');
      await page.evaluate(() => {
        const dlg = document.querySelector('#quote-dialog');
        dlg.scrollTop = dlg.scrollHeight;
      });
      await new Promise((r) => setTimeout(r, 600));
      ov = await overflow(page);
      await page.screenshot({ path: `${OUT}/dialog-${tag}.png` });
      summary.push({
        shot: `dialog-${tag}.png`,
        ...ov,
        overflowX: ov.scrollWidth > ov.innerWidth + 1,
      });
      console.log(`done ${tag}`);
    } catch (error) {
      summary.push({ shot: tag, error: String(error && error.message ? error.message : error) });
      console.error(`FAILED ${tag}:`, error && error.message ? error.message : error);
    } finally {
      saveSummary();
      if (page) {
        try {
          await page.close();
        } catch {
          /* already closed */
        }
      }
    }
  }
}

await browser.close();
saveSummary();
const bad = summary.filter((s) => s.overflowX);
const errs = summary.filter((s) => s.error);
console.log(`\nCaptures recorded: ${summary.length}`);
console.log(`Horizontal overflow: ${bad.length ? JSON.stringify(bad) : 'none'}`);
console.log(`Errors: ${errs.length ? JSON.stringify(errs) : 'none'}`);
