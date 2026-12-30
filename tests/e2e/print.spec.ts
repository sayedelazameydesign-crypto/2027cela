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

  test('printing the open summary produces a contentful PDF', async ({ page }) => {
    await page.goto('/');
    // With the dialog closed the print stylesheet correctly yields a
    // near-blank document; opening the summary must add real content.
    const blankPdf = await page.pdf();
    expect(blankPdf.subarray(0, 4).toString()).toBe('%PDF');

    await page.fill('#lead-name', 'Sara Ali');
    await page.fill('#lead-contact', 'sara@example.com');
    await page.selectOption('#lead-garment', 'tshirt');
    await page.fill('#lead-quantity', '50');
    await page.selectOption('#lead-design', 'ready');
    await page.locator('#lead-form button[type="submit"]').click();
    await expect(page.locator('#quote-dialog')).toBeVisible();

    const summaryPdf = await page.pdf();
    expect(summaryPdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(summaryPdf.length).toBeGreaterThan(blankPdf.length);
  });
});
