import { expect, test, type Page } from '@playwright/test';

// The copy-summary fallback writes to the clipboard on user action only.
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

function localISODate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function fillValidForm(page: Page): Promise<void> {
  await page.fill('#lead-name', 'Sara Ali');
  await page.fill('#lead-contact', 'sara@example.com');
  await page.selectOption('#lead-garment', 'tshirt');
  await page.fill('#lead-quantity', '50');
  await page.selectOption('#lead-design', 'ready');
}

async function submitForm(page: Page): Promise<void> {
  await page.locator('#lead-form button[type="submit"]').click();
}

test.describe('quote form reliability', () => {
  test('empty submit shows per-field errors, aria-invalid, and moves focus to the first error', async ({
    page,
  }) => {
    await page.goto('/');
    await submitForm(page);

    await expect(page.locator('#err-name')).toBeVisible();
    await expect(page.locator('#err-name')).toHaveText(/\S+/);
    await expect(page.locator('#lead-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#lead-name')).toHaveAttribute('aria-describedby', /err-name/);
    await expect(page.locator('#err-contact')).toBeVisible();
    await expect(page.locator('#lead-name')).toBeFocused();
  });

  test('phone without a country code is rejected at the contact field', async ({ page }) => {
    await page.goto('/');
    await fillValidForm(page);
    await page.fill('#lead-contact', '01001234567');
    await submitForm(page);

    await expect(page.locator('#err-contact')).toBeVisible();
    await expect(page.locator('#err-contact')).toHaveText(/country code/);
    await expect(page.locator('#quote-dialog')).toBeHidden();
  });

  test('past needed-by dates are blocked by both the min attribute and validation', async ({
    page,
  }) => {
    await page.goto('/');
    const today = new Date();
    await expect(page.locator('#lead-needed')).toHaveAttribute('min', localISODate(today));

    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    await fillValidForm(page);
    await page.fill('#lead-needed', localISODate(yesterday));
    await submitForm(page);

    await expect(page.locator('#err-needed')).toBeVisible();
    await expect(page.locator('#lead-needed')).toHaveAttribute('aria-invalid', 'true');
  });

  test('valid submit opens the summary; sending needs consent; copy fallback works', async ({
    page,
  }) => {
    await page.goto('/');
    await fillValidForm(page);
    await submitForm(page);

    const dialog = page.locator('#quote-dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#quote-print')).toContainText('Sara Ali');
    await expect(page.locator('#quote-print')).toContainText('T-shirts');

    // Consent gates every sending channel.
    await expect(page.locator('#btn-whatsapp')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#btn-email')).toHaveAttribute('aria-disabled', 'true');

    await page.locator('#consent').check();
    await expect(page.locator('#btn-whatsapp')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#btn-whatsapp')).toHaveAttribute('href', /wa\.me\/201126212452/);

    // The copy fallback is local-only and user-triggered: it reports success
    // in the status line and never requires the consent box.
    await page.locator('#btn-copy').click();
    await expect(page.locator('#copy-status')).toBeVisible();
    await expect(page.locator('#copy-status')).toContainText(/copied/i);
  });

  /**
   * Each service page links to the quote form with ?from=<slug>, so the
   * summary the visitor sends names the page it came from. That is how the
   * operator counts enquiries per page — no analytics, no cookie, no stored
   * state: the label only exists inside the message the visitor sends.
   */
  test('records the service page the request came from, in both languages', async ({ page }) => {
    // Each service page's single call to action carries the source label.
    await page.goto('/graphic-design');
    await expect(page.locator('.page-cta a.btn-accent')).toHaveAttribute(
      'href',
      '/?from=graphic-design#quote',
    );
    await page.goto('/?from=graphic-design#quote');
    await fillValidForm(page);
    await submitForm(page);

    await expect(page.locator('#quote-print')).toContainText('Sent from page');
    await expect(page.locator('#quote-print dd').last()).toHaveText('/graphic-design');

    await page.locator('#consent').check();
    const href = await page.locator('#btn-whatsapp').getAttribute('href');
    expect(decodeURIComponent(href ?? '')).toContain('Sent from page: /graphic-design');

    await page.goto('/ar/garment-design');
    await expect(page.locator('.page-cta a.btn-accent')).toHaveAttribute(
      'href',
      '/ar/?from=garment-design#quote',
    );
    await page.goto('/ar/?from=garment-design#quote');
    await fillValidForm(page);
    await submitForm(page);
    await expect(page.locator('#quote-print')).toContainText('أُرسل من الصفحة');
    await expect(page.locator('#quote-print dd').last()).toHaveText('/garment-design');
  });

  test('a hand-written ?from= value cannot inject text into the summary', async ({ page }) => {
    await page.goto('/?from=..%2F%3Cscript%3Ealert(1)%3C%2Fscript%3E#quote');
    await fillValidForm(page);
    await submitForm(page);
    // The invalid value falls back to the page's own path, as plain text.
    await expect(page.locator('#quote-print')).not.toContainText('alert(1)');
    await expect(page.locator('#quote-print dd').last()).toHaveText('/');
  });
});
