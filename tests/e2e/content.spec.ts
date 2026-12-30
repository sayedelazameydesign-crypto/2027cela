import { test, expect } from '@playwright/test';

test('techniques guide lists each technique with a one-liner', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tech-defs dt')).toHaveCount(7);
  await expect(page.locator('.tech-defs').getByText('Screen printing')).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/photo-like artwork/)).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/vintage look/)).toBeVisible();
});

test('FAQPage structured data mirrors the visible FAQ (EN)', async ({ page }) => {
  await page.goto('/');
  const schema = page.locator('script[type="application/ld+json"]', { hasText: 'FAQPage' });
  await expect(schema).toHaveCount(1);
  const text = await schema.textContent();
  expect(text).toContain('"@type": "FAQPage"');
  expect(text).toContain('Do you accept small quantities?');
  expect(text).toContain('How is the price calculated?');
  expect(text).toContain('How long does production take');
});

test('Arabic techniques guide and FAQ schema render', async ({ page }) => {
  await page.goto('/ar/');
  await expect(page.locator('.tech-defs dt')).toHaveCount(7);
  await expect(page.locator('.tech-defs').getByText('سلك سكرين')).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/الكميات الكبيرة/)).toBeVisible();
  const schema = page.locator('script[type="application/ld+json"]', { hasText: 'FAQPage' });
  await expect(schema).toHaveCount(1);
  expect(await schema.textContent()).toContain('كيف يُحسب السعر؟');
});
