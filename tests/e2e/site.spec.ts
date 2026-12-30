import { expect, test } from '@playwright/test';

test.describe('static site (EN/AR)', () => {
  test('home page loads with hero and quote form', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Celia Print/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('#lead-form')).toBeVisible();
    await expect(page.locator('#lead-name')).toBeVisible();
    await expect(page.locator('.wa-float')).toHaveAttribute('href', /wa\.me\/\d+/);
  });

  test('header navigation scrolls the section clear of the sticky header', async ({ page }) => {
    await page.goto('/');
    await page.locator('.header-cta').click();
    await expect
      .poll(async () => {
        const section = await page.locator('#quote').boundingBox();
        const header = await page.locator('.site-header').boundingBox();
        if (!section || !header) return false;
        return section.y >= header.y + header.height - 2;
      })
      .toBe(true);
  });

  test('Arabic home is RTL with a visible Arabic heading and form', async ({ page }) => {
    await page.goto('/ar/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('#lead-form')).toBeVisible();
  });

  test('privacy pages render in both languages', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/privacy/i);

    await page.goto('/ar/privacy');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/الخصوصية/);
  });

  test('custom 404 page renders its message', async ({ page }) => {
    await page.goto('/404.html');
    await expect(page.locator('body')).toContainText('404');
  });

  test('mobile viewport shows the mobile CTA bar and hides the WhatsApp float', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('.mobile-cta')).toBeVisible();
    await expect(page.locator('.wa-float')).toBeHidden();
  });
});
