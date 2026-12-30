/* global console, setTimeout, document, window */
/**
 * TEMPORARY screenshot script (removed after the visual pass).
 * Captures the CELIA.PRO preview at the agreed viewport widths, in Arabic
 * and English: hero, work gallery, and the quote dialog — plus a scripted
 * horizontal-overflow measurement for every combination.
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

const browser = await puppeteer.launch({
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'],
});
const summary = [];

async function openPage(vp, lang) {
  const page = await browser.newPage();
  await page.setViewport({
    width: vp.w,
    height: vp.h,
    deviceScaleFactor: 1,
    isMobile: vp.w <= 768,
    hasTouch: vp.w <= 768,
  });
  await page.goto(BASE, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('h1');
  if (lang === 'en') await page.click('#lang-toggle');
  await new Promise((r) => setTimeout(r, 600));
  return page;
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }));
}

for (const lang of LANGS) {
  for (const vp of VIEWPORTS) {
    const tag = `${lang}-${vp.name}x${vp.h}`;
    // --- hero ---
    let page = await openPage(vp, lang);
    let ov = await overflow(page);
    await page.screenshot({ path: `${OUT}/hero-${tag}.png` });
    summary.push({ shot: `hero-${tag}.png`, ...ov, overflowX: ov.scrollWidth > ov.innerWidth + 1 });

    // --- gallery ---
    await page.evaluate(() => {
      document.querySelector('#work').scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await new Promise((r) => setTimeout(r, 1000));
    ov = await overflow(page);
    await page.screenshot({ path: `${OUT}/work-${tag}.png` });
    summary.push({ shot: `work-${tag}.png`, ...ov, overflowX: ov.scrollWidth > ov.innerWidth + 1 });
    await page.close();

    // --- quote dialog ---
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
    await page.click('#lead-form button[type="submit"]');
    await page.waitForSelector('#quote-dialog[open]', { timeout: 5000 });
    await page.click('#consent');
    await new Promise((r) => setTimeout(r, 600));
    ov = await overflow(page);
    await page.screenshot({ path: `${OUT}/dialog-${tag}.png` });
    summary.push({
      shot: `dialog-${tag}.png`,
      ...ov,
      overflowX: ov.scrollWidth > ov.innerWidth + 1,
    });
    await page.close();
    console.log(`done ${tag}`);
  }
}

await browser.close();
writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2));
const bad = summary.filter((s) => s.overflowX);
console.log(`\nShots captured: ${summary.length}`);
console.log(`Horizontal overflow detected: ${bad.length ? JSON.stringify(bad) : 'none'}`);
