import { test, expect } from '@playwright/test';

test('techniques guide lists each technique with a one-liner', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.tech-defs dt')).toHaveCount(8);
  await expect(page.locator('.tech-defs').getByText('Screen printing')).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/photo-like artwork/)).toBeVisible();
  await expect(page.locator('.tech-defs').getByText('DTG')).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/vintage look/)).toBeVisible();
});

test('FAQPage structured data mirrors the visible FAQ (EN)', async ({ page }) => {
  await page.goto('/');
  // Script elements have no rendered text, so hasText cannot match them;
  // read the ld+json blocks' textContent directly instead.
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const faqBlocks = blocks.filter((t) => t.includes('FAQPage'));
  expect(faqBlocks).toHaveLength(1);
  const text = faqBlocks[0] ?? '';
  expect(text).toContain('"@type": "FAQPage"');
  expect(text).toContain('Do you accept small quantities?');
  expect(text).toContain('How is the price calculated?');
  expect(text).toContain('How long does production take');
});

test('Arabic techniques guide and FAQ schema render', async ({ page }) => {
  await page.goto('/ar/');
  await expect(page.locator('.tech-defs dt')).toHaveCount(8);
  await expect(page.locator('.tech-defs').getByText('سلك سكرين')).toBeVisible();
  await expect(page.locator('.tech-defs').getByText(/من تصميم واحد/)).toBeVisible();
  await expect(page.locator('.tech-defs').getByText('DTG')).toBeVisible();
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const faqBlocks = blocks.filter((t) => t.includes('FAQPage'));
  expect(faqBlocks).toHaveLength(1);
  expect(faqBlocks[0] ?? '').toContain('كيف يُحسب السعر؟');
});

test('discovery metadata: og:site_name, hero preload, enriched Organization', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    'content',
    'Celia Print',
  );
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute(
    'href',
    './work/work-amaretto-coffee-tee.avif',
  );
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  const org = blocks.find((t) => t.includes('LocalBusiness')) ?? '';
  expect(org).toContain('"knowsAbout"');
  expect(org).toContain('Screen printing');
  expect(org).toContain('DTG');
  expect(org).toContain('Garment graphic design');
});

test('shop: every card states the outcome and what the buyer receives', async ({ page }) => {
  await page.goto('/shop');
  await expect(page.locator('h1')).toHaveText(
    'Press-ready designs that print right the first time',
  );
  await expect(page.locator('.product-card')).toHaveCount(6);
  await expect(page.locator('.product-card .product-outcome')).toHaveCount(6);
  await expect(page.locator('.product-card .deliverables')).toHaveCount(6);
  // The first card lists the formats, the spot colors, the underbase, and the license.
  const first = page.locator('.product-card').first();
  await expect(first.locator('.deliverables dt')).toHaveText([
    'File formats',
    'Spot colors',
    'Underbase',
    'License',
  ]);
  await expect(first.locator('.deliverables dd').first()).toHaveText('AI · EPS · SVG');
  await expect(first.locator('.product-price')).toHaveText('$15');
  // The order button carries the published price in the pre-filled message.
  await expect(first.locator('a.btn')).toHaveAttribute('href', /text=.*%2415.*/);
});

test('color separation: every price card lists the formats and the screen count', async ({
  page,
}) => {
  await page.goto('/color-separation');
  await expect(page.locator('h1')).toHaveText(
    'Separations that burn clean and print right the first time',
  );
  await expect(page.locator('.price-card')).toHaveCount(4);
  await expect(page.locator('.price-card .deliverables')).toHaveCount(4);
  await expect(page.locator('.price-card').first().locator('.price')).toHaveText('$15');
  await expect(page.locator('.price-card').first().locator('.deliverables dt')).toHaveText([
    'File formats',
    'Resolution',
    'Color channels',
    'Underbase',
    'Proof',
  ]);
});

test('custom t-shirt printing: the quote inputs and the deliverables are visible', async ({
  page,
}) => {
  await page.goto('/custom-t-shirt-printing');
  await expect(page.locator('h1')).toContainText('Your design, printed right');
  await expect(
    page.getByRole('heading', { name: 'What we need from you to quote accurately' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What you get' })).toBeVisible();
  await expect(page.getByText('300 DPI at the final print size')).toBeVisible();
  // No garment price is published on the page.
  await expect(page.locator('main')).not.toContainText('$');
});

test('Arabic sales pages mirror the English structure', async ({ page }) => {
  await page.goto('/ar/shop');
  await expect(page.locator('.product-card')).toHaveCount(6);
  await expect(page.locator('.product-card .deliverables')).toHaveCount(6);
  await page.goto('/ar/custom-t-shirt-printing');
  await expect(page.getByRole('heading', { name: 'ما الذي تستلمه' })).toBeVisible();
});
