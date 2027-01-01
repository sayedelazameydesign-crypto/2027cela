import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * Phase 0 proof of concept (docs/3d-roadmap.md): the experimental 3D page
 * must degrade to a still poster photo when WebGL is unavailable, and the
 * full flow (load, color, technique, view, export) must work when it is.
 * Headless Chromium can lack usable WebGL on some runners, so the load
 * step accepts either outcome and only then drives the live controls.
 */

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function expectNoAxeViolations(page: import('@playwright/test').Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    results.violations.map((v) => v.id),
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

test('EN preview: poster first, live 3D controls after explicit load', async ({ page }) => {
  await page.goto('/3d-preview.html');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.studio-poster')).toBeVisible();
  await expect(page.locator('#studio-controls')).toBeDisabled();
  await expectNoAxeViolations(page);

  await page.click('#studio-load');
  await expect
    .poll(async () => {
      const canvas = await page.locator('.studio-canvas').count();
      const live = (await page.locator('#studio-live').textContent()) ?? '';
      return canvas > 0 ? 'live' : live.length > 0 ? 'fallback' : 'pending';
    })
    .not.toBe('pending');

  if ((await page.locator('.studio-canvas').count()) === 0) {
    // No usable WebGL here: the poster and quote flow must remain.
    await expect(page.locator('.studio-poster')).toBeVisible();
    await expect(page.locator('#studio-live')).toContainText(/could not start/i);
    return;
  }

  await expect(page.locator('.studio-canvas')).toBeVisible();
  await expect(page.locator('#studio-controls')).toBeEnabled();

  await page.click('.studio-swatch[data-color="brand"]');
  await expect(page.locator('#studio-state')).toContainText('Celia green');

  await page.selectOption('#studio-technique', 'foam');
  await expect(page.locator('#studio-state')).toContainText('Foam');

  await page.selectOption('#studio-garment', 'hoodie');
  await expect(page.locator('#studio-state')).toContainText('Hoodie');

  await page.selectOption('#studio-position', 'chest');
  await expect(page.locator('#studio-state')).toContainText('left chest position');

  await page.selectOption('#studio-position', 'sleeve');
  await expect(page.locator('#studio-state')).toContainText('sleeve position');

  // A tank top has no sleeves: the sleeve option disables and the
  // position falls back to the front instead of showing nothing.
  await page.selectOption('#studio-garment', 'tank');
  await expect(page.locator('#studio-state')).toContainText('Tank top');
  await expect(page.locator('#studio-state')).toContainText('front position');
  await expect(page.locator('#studio-position option[value="sleeve"]')).toBeDisabled();

  await page.click('#studio-back');
  await expect(page.locator('#studio-back')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#studio-state')).toContainText('front position');

  await page.click('#studio-front');
  await expect(page.locator('#studio-front')).toHaveAttribute('aria-pressed', 'true');

  const downloadPromise = page.waitForEvent('download');
  await page.click('#studio-export');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/);

  await page.focus('#studio-stage');
  await page.keyboard.press('ArrowRight');
  await expectNoAxeViolations(page);
});

test('AR preview is RTL and localizes the studio state', async ({ page }) => {
  await page.goto('/ar/3d-preview.html');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#studio-controls')).toBeDisabled();

  await page.click('#studio-load');
  await expect
    .poll(async () => {
      const canvas = await page.locator('.studio-canvas').count();
      const live = (await page.locator('#studio-live').textContent()) ?? '';
      return canvas > 0 ? 'live' : live.length > 0 ? 'fallback' : 'pending';
    })
    .not.toBe('pending');

  if ((await page.locator('.studio-canvas').count()) === 0) {
    await expect(page.locator('.studio-poster')).toBeVisible();
    return;
  }

  await page.click('.studio-swatch[data-color="navy"]');
  await expect(page.locator('#studio-state')).toContainText('كحلي عميق');
  await expectNoAxeViolations(page);
});

test('EN custom t-shirt page carries the studio with a static poster fallback', async ({
  page,
}) => {
  await page.goto('/custom-t-shirt-printing');
  await expect(page.locator('#studio-heading')).toBeVisible();
  await expect(page.locator('.studio-poster')).toBeVisible();
  await expect(page.locator('#studio-controls')).toBeDisabled();
  await expectNoAxeViolations(page);

  await page.click('#studio-load');
  await expect
    .poll(async () => {
      const canvas = await page.locator('.studio-canvas').count();
      const live = (await page.locator('#studio-live').textContent()) ?? '';
      return canvas > 0 ? 'live' : live.length > 0 ? 'fallback' : 'pending';
    })
    .not.toBe('pending');

  if ((await page.locator('.studio-canvas').count()) === 0) {
    await expect(page.locator('.studio-poster')).toBeVisible();
    return;
  }
  await expect(page.locator('#studio-controls')).toBeEnabled();
  // The quote CTA next to the studio keeps the manual-send flow intact.
  await expect(page.locator('a[href="/?from=custom-t-shirt-printing#quote"]')).toBeVisible();
  await expectNoAxeViolations(page);
});
