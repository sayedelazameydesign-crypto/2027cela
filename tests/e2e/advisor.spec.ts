import { expect, test } from '@playwright/test';

// The technique advisor is progressive enhancement: it renders suggestions
// from the garment type, the approximate quantity, and the design status —
// with no prices and no minimum quantities anywhere in its output.

test.describe('technique advisor', () => {
  test('starts as a quiet hint and reacts to garment and quantity (EN)', async ({ page }) => {
    await page.goto('/');
    const advisor = page.locator('#lead-advisor');

    await expect(advisor).toHaveText(/approximate quantity/i);

    await page.selectOption('#lead-garment', 'tshirt');
    await page.fill('#lead-quantity', '5');
    await page.selectOption('#lead-design', 'ready');

    await expect(advisor).toContainText('Techniques that usually fit this request');
    const items = advisor.locator('.advisor-list .advisor-item');
    await expect(items).toHaveCount(3);
    await expect(items.first()).toContainText('DTF');

    // Larger quantities move screen printing to the top.
    await page.fill('#lead-quantity', '200');
    await expect(items.first()).toContainText('Screen printing');
  });

  test('suggests techniques on the Arabic page in the visitor language', async ({ page }) => {
    await page.goto('/ar/');
    const advisor = page.locator('#lead-advisor');

    await page.selectOption('#lead-garment', 'hoodie');
    await page.fill('#lead-quantity', '٤');
    await page.selectOption('#lead-design', 'ready');

    await expect(advisor).toContainText('تقنيات تناسب هذا الطلب عادةً');
    const items = advisor.locator('.advisor-list .advisor-item');
    await expect(items.first()).toContainText('DTF');

    // The design-help note is absent once the design is ready...
    await expect(advisor).not.toContainText('أحتاج مساعدة في التصميم');
    // ...but appears for visitors who still need artwork.
    await page.selectOption('#lead-design', 'need-design');
    await expect(advisor).toContainText('نجهّز التصميم معك قبل الطباعة');
  });

  test('never shows prices, minimum quantities, or timelines', async ({ page }) => {
    await page.goto('/');
    const advisor = page.locator('#lead-advisor');

    for (const [garment, quantity] of [
      ['tshirt', '5'],
      ['hoodie', '25'],
      ['workwear', '100'],
      ['team', '1000'],
    ] as const) {
      await page.selectOption('#lead-garment', garment);
      await page.fill('#lead-quantity', quantity);
      const text = (await advisor.textContent()) ?? '';
      expect(text).not.toMatch(/EGP|جنيه|price|minimum|MOQ|day|يوم/i);
    }
  });
});
