import { expect, test } from '@playwright/test';

/**
 * The "Print Atelier" chrome (header, floating CTAs, footer) is injected from
 * shared partials at build time, so every page must ship the same identity:
 * the same brand mark, the same navigation, the same language switch to the
 * equivalent page in the other language, and the same contact anchors.
 */

const PAGES = [
  { path: '/', lang: '/ar/', home: '', hero: '.hero' },
  { path: '/shop', lang: '/ar/shop', home: '/', hero: '.page-hero' },
  { path: '/color-separation', lang: '/ar/color-separation', home: '/', hero: '.page-hero' },
  {
    path: '/custom-t-shirt-printing',
    lang: '/ar/custom-t-shirt-printing',
    home: '/',
    hero: '.page-hero',
  },
  { path: '/screen-printing', lang: '/ar/screen-printing', home: '/', hero: '.page-hero' },
  { path: '/graphic-design', lang: '/ar/graphic-design', home: '/', hero: '.page-hero' },
  { path: '/garment-design', lang: '/ar/garment-design', home: '/', hero: '.page-hero' },
  { path: '/printing-guide', lang: '/ar/printing-guide', home: '/', hero: '.page-hero' },
  { path: '/privacy', lang: '/ar/privacy', home: '/', hero: '.page-hero' },
  { path: '/terms', lang: '/ar/terms', home: '/', hero: '.page-hero' },
  { path: '/ar/', lang: '/', home: '', hero: '.hero' },
  { path: '/ar/shop', lang: '/shop', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/color-separation', lang: '/color-separation', home: '/ar/', hero: '.page-hero' },
  {
    path: '/ar/custom-t-shirt-printing',
    lang: '/custom-t-shirt-printing',
    home: '/ar/',
    hero: '.page-hero',
  },
  { path: '/ar/screen-printing', lang: '/screen-printing', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/graphic-design', lang: '/graphic-design', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/garment-design', lang: '/garment-design', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/printing-guide', lang: '/printing-guide', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/privacy', lang: '/privacy', home: '/ar/', hero: '.page-hero' },
  { path: '/ar/terms', lang: '/terms', home: '/ar/', hero: '.page-hero' },
  // The 404 page is served for any unmatched path; it has no Arabic
  // counterpart, so its language link points at the Arabic home page.
  { path: '/404.html', lang: '/ar/', home: '/', hero: '.page-hero' },
] as const;

for (const { path, lang, home, hero } of PAGES) {
  test(`${path} carries the shared chrome`, async ({ page }) => {
    await page.goto(path);

    // Shared header
    await expect(page.locator('.site-header .brand-mark')).toBeVisible();
    await expect(page.locator('.site-header .brand-text')).toBeVisible();
    await expect(page.locator('#primary-nav')).toBeVisible();
    await expect(page.locator('#primary-nav .lang-link')).toHaveAttribute('href', lang);
    await expect(page.locator('#primary-nav .header-cta')).toHaveAttribute('href', `${home}#quote`);
    await expect(page.locator('#primary-nav a[href$="#services"]')).toHaveCount(1);

    // Shared footer + floating CTAs
    await expect(page.locator('.site-footer .footer-inner')).toBeVisible();
    await expect(page.locator('.wa-float')).toHaveAttribute('href', /wa\.me\/\d+/);
    await expect(page.locator('.mobile-cta a').first()).toHaveAttribute('href', `${home}#quote`);

    // The body keeps the theme rhythm (dark hero band).
    await expect(page.locator(hero)).toBeVisible();
  });
}

// The shared chrome is the only entry script on the sub-pages, so it has to
// initialize itself; this is the behavioural guard for that.
for (const path of ['/shop', '/custom-t-shirt-printing', '/printing-guide', '/ar/shop']) {
  test(`the mobile disclosure works on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const toggle = page.locator('.nav-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#primary-nav')).toHaveClass(/is-open/);
    // The floating WhatsApp pill is replaced by the fixed mobile bar.
    await expect(page.locator('.mobile-cta')).toBeVisible();
    await expect(page.locator('.wa-float')).toBeHidden();
  });
}

test('the Arabic sub-page is RTL and keeps its own anchors', async ({ page }) => {
  await page.goto('/ar/shop');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('#primary-nav a[href$="#services"]')).toHaveAttribute(
    'href',
    '/ar/#services',
  );
});
