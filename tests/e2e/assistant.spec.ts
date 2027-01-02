import { test, expect } from '@playwright/test';

// The smart assistant ships with the shared chrome on every page. In tests
// (and until ASSISTANT_ENDPOINT is set for the production build) it answers
// locally from the site's published data — no network call is made — so
// these cases are deterministic.

test('Arabic assistant opens and answers the techniques question', async ({ page }) => {
  await page.goto('/ar/');
  await page.getByRole('button', { name: 'المساعد الذكي' }).click();

  const dialog = page.getByRole('dialog', { name: 'المساعد الذكي' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/لا يُرسَل شيء/)).toBeVisible();

  await dialog.getByPlaceholder(/اسأل/).fill('ما هي تقنيات الطباعة المتاحة؟');
  await dialog.getByRole('button', { name: 'إرسال' }).click();

  await expect(dialog.getByText(/DTG/)).toBeVisible();
  await expect(dialog.getByText(/سلك سكرين/)).toBeVisible();
});

test('English assistant answers the prices question without inventing one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Smart assistant' }).click();

  const dialog = page.getByRole('dialog', { name: 'Smart assistant' });
  await expect(dialog).toBeVisible();

  await dialog.getByPlaceholder(/Ask about/).fill('What are the prices?');
  await dialog.getByRole('button', { name: 'Send' }).click();

  await expect(dialog.getByText(/confirmed with you in writing/)).toBeVisible();
  await expect(dialog.getByText(/color-separation/i)).toBeVisible();
});
