import { expect, test } from '@playwright/test';

// The separation advisor tailors a service recommendation from artwork kind,
// garment color, and needed output; it calculates locally in the browser and
// pre-fills the WhatsApp CTA with the recommendation title.

test.describe('separation file advisor', () => {
  test('recommends by artwork, garment, and output; CTA carries the pick (EN)', async ({
    page,
  }) => {
    await page.goto('/color-separation');
    const result = page.locator('#sep-result');

    // Defaults: flat artwork, light garment, screen films -> spot separation.
    await expect(result).toContainText('Spot-color separation');

    await page.selectOption('#sep-artwork', 'photo');
    await expect(result).toContainText('Simulated process separation');

    // Dark garments add the white-underbase note for screen work...
    await page.selectOption('#sep-garment', 'dark');
    await expect(result).toContainText('white underbase is built into this separation');

    // ...but DTF output drops the note and still pre-fills the CTA.
    await page.selectOption('#sep-need', 'dtf');
    await expect(result).toContainText('DTF file prep');
    await expect(result).not.toContainText('underbase is built into this separation');
    await expect(page.locator('#sep-cta')).toHaveAttribute('href', /wa\.me\/\d+\?text=.*DTF/);
  });

  test('answers in Arabic on the Arabic page', async ({ page }) => {
    await page.goto('/ar/color-separation');
    const result = page.locator('#sep-result');

    await expect(result).toContainText('فصل ألوان سبوت');

    await page.selectOption('#sep-need', 'editable');
    await expect(result).toContainText('إعادة رسم فيكتور');
  });
});
