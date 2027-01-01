import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Scroll-reveal starts .reveal elements at opacity 0 and fades them in
  // over 0.55s. Auditing mid-fade measures colours blended with the page
  // background (e.g. --accent at partial opacity), which axe once reported
  // as a false 3.25:1 contrast failure in CI. Reduced motion makes the
  // stylesheet render every element at its final state, deterministically.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

const PAGES = [
  { path: '/', label: 'EN home' },
  { path: '/ar/', label: 'AR home' },
  { path: '/shop', label: 'EN shop' },
  { path: '/ar/shop', label: 'AR shop' },
  { path: '/color-separation', label: 'EN color separation' },
  { path: '/ar/color-separation', label: 'AR color separation' },
  { path: '/custom-t-shirt-printing', label: 'EN custom t-shirt printing' },
  { path: '/ar/custom-t-shirt-printing', label: 'AR custom t-shirt printing' },
  { path: '/screen-printing', label: 'EN screen printing' },
  { path: '/ar/screen-printing', label: 'AR screen printing' },
  { path: '/graphic-design', label: 'EN graphic design' },
  { path: '/ar/graphic-design', label: 'AR graphic design' },
  { path: '/garment-design', label: 'EN garment design' },
  { path: '/ar/garment-design', label: 'AR garment design' },
  { path: '/printing-guide', label: 'EN printing guide' },
  { path: '/ar/printing-guide', label: 'AR printing guide' },
  { path: '/privacy', label: 'EN privacy' },
  { path: '/ar/privacy', label: 'AR privacy' },
  { path: '/terms', label: 'EN terms' },
  { path: '/ar/terms', label: 'AR terms' },
  { path: '/404.html', label: '404 page' },
] as const;

/**
 * Automated WCAG 2.0/2.1 AA checks (axe-core). Color-contrast and interactive
 * rules run in a real browser, so these also guard the Phase 2 palette and
 * per-field form error wiring against regressions.
 */
async function expectNoAxeViolations(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    results.violations.map((v) => v.id),
    `${label} violations: ${JSON.stringify(results.violations, null, 2)}`,
  ).toEqual([]);
}

for (const { path, label } of PAGES) {
  test(`no WCAG AA violations on ${label}`, async ({ page }) => {
    await page.goto(path);
    await expectNoAxeViolations(page, label);
  });
}

test('no WCAG AA violations with the quote dialog open', async ({ page }) => {
  await page.goto('/');
  await page.fill('#lead-name', 'Sara Ali');
  await page.fill('#lead-contact', 'sara@example.com');
  await page.selectOption('#lead-garment', 'tshirt');
  await page.fill('#lead-quantity', '50');
  await page.selectOption('#lead-design', 'ready');
  await page.locator('#lead-form button[type="submit"]').click();
  await expect(page.locator('#quote-dialog')).toBeVisible();

  await expectNoAxeViolations(page, 'quote dialog');
});
