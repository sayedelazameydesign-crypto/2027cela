import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  // Reduced motion renders .reveal cards at their final state immediately.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
});

test('garment filter narrows the gallery and reports the count', async ({ page }) => {
  const cards = page.locator('.work-card');
  await expect(cards).toHaveCount(4);
  await expect(page.locator('#work-status')).toHaveText('Showing 4 of 4 works');

  await page.getByRole('button', { name: 'T-shirts', exact: true }).click();
  await expect(page.locator('.work-card[data-category="tshirts"]')).toHaveCount(3);
  await expect(page.locator('.work-card[data-category="tshirts"]').first()).toBeVisible();
  await expect(page.locator('.work-card[data-category="tank"]')).toHaveCount(1);
  await expect(page.locator('.work-card[data-category="tank"]').first()).toBeHidden();
  await expect(page.getByRole('button', { name: 'T-shirts', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: 'All works', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.locator('#work-status')).toHaveText('Showing 3 of 4 works');

  await page.getByRole('button', { name: 'Tank top', exact: true }).click();
  await expect(page.locator('.work-card[data-category="tank"]')).toBeVisible();
  await expect(page.locator('#work-status')).toHaveText('Showing 1 of 4 works');

  await page.getByRole('button', { name: 'All works', exact: true }).click();
  await expect(page.locator('.work-card:visible')).toHaveCount(4);
  await expect(page.locator('#work-status')).toHaveText('Showing 4 of 4 works');
});

test('zoom button opens the lightbox and Escape closes it', async ({ page }) => {
  const zoom = page.locator('[data-zoom]').first();
  await zoom.click();

  const dialog = page.locator('#work-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#work-dialog-img')).toHaveAttribute('src', /work-cartoon-tee-design/);
  await expect(page.locator('#work-dialog-title')).toHaveText('Cartoon graphic T-shirt design');
  await expect(page.locator('#work-dialog-tag')).toHaveText('T-shirt · Graphic design');
  await expect(page.locator('#work-dialog-desc')).toHaveText(
    'Full garment artwork combining a cartoon character, big lettering, and slogan details.',
  );

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  // The native <dialog> returns focus to the invoking button on close.
  await expect(zoom).toBeFocused();
});

test('no WCAG AA violations with the lightbox open', async ({ page }) => {
  await page.locator('[data-zoom]').first().click();
  await expect(page.locator('#work-dialog')).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});

test('Arabic gallery filters and status text work', async ({ page }) => {
  await page.goto('/ar/');
  await page.getByRole('button', { name: 'تيشيرتات', exact: true }).click();
  await expect(page.locator('.work-card[data-category="tshirts"]')).toHaveCount(3);
  await expect(page.locator('.work-card[data-category="tshirts"]').first()).toBeVisible();
  await expect(page.locator('#work-status')).toHaveText('عرض 3 من 4 من الأعمال');
  await expect(page.getByRole('button', { name: 'تيشيرتات', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
