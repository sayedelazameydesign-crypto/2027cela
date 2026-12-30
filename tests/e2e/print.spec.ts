import { expect, test } from '@playwright/test';

test.describe('print behavior', () => {
  test('a closed dialog never prints a blank page; an open one prints only the summary', async ({
    page,
  }) => {
    await page.goto('/');

    // Printing the page with no preview open: the dialog contributes
    // nothing, and the page chrome is suppressed by the print stylesheet.
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#quote-dialog')).toBeHidden();
    await expect(page.locator('.site-header')).toBeHidden();
    await expect(page.locator('main')).toBeHidden();

    await page.emulateMedia({ media: 'screen' });
    await page.fill('#lead-name', 'Sara Ali');
    await page.fill('#lead-contact', 'sara@example.com');
    await page.selectOption('#lead-garment', 'tshirt');
    await page.fill('#lead-quantity', '50');
    await page.selectOption('#lead-design', 'ready');
    await page.locator('#lead-form button[type="submit"]').click();
    await expect(page.locator('#quote-dialog')).toBeVisible();

    // Now the open dialog is the printed document: summary visible,
    // dialog actions (the .no-print controls) hidden.
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#quote-dialog')).toBeVisible();
    await expect(page.locator('#quote-print')).toBeVisible();
    await expect(page.locator('.dialog-actions')).toBeHidden();
  });

  test('produces a non-empty PDF from the print stylesheet', async ({ page }) => {
    await page.goto('/');
    const pdf = await page.pdf();
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
