/**
 * Build-time markup for the shop catalog and the color-separation price cards.
 *
 * The visible cards are generated from the same catalog that produces the
 * JSON-LD and the /llms.txt summary, so the sales copy a visitor reads and
 * the copy a crawler or an AI model reads are the same strings. A price, a
 * deliverable, or a claim cannot change in one place and stay stale in the
 * other.
 *
 * The shop and color-separation pages carry the <!--include:products--> and
 * <!--include:prices--> markers; the build replaces them with the markup
 * below (see ../vite.config.ts). The markup is emitted with relative
 * indentation because the build re-indents it to the marker's own column.
 */

import { orderTokenFor, separationPrices, shopCatalog, type Lang } from './catalog.ts';

/** Escape the five characters that matter inside HTML text and attributes. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The heading above the "what you receive" list on every card. */
const DELIVERABLES_TITLE: Record<Lang, string> = {
  en: 'What you receive',
  ar: 'ما الذي تستلمه',
};

/**
 * The shared "what you receive" list: a short label and its value, one row
 * per spec (file formats, screens, resolution, license).
 */
function deliverablesMarkup(rows: { label: string; value: string }[], indent: string): string {
  const items = rows
    .map(
      (row) =>
        `${indent}  <div>\n${indent}    <dt>${escapeHtml(row.label)}</dt>\n${indent}    <dd>${escapeHtml(row.value)}</dd>\n${indent}  </div>`,
    )
    .join('\n');
  return `${indent}<dl class="deliverables">\n${items}\n${indent}</dl>`;
}

/** The shop product grid, generated from the catalog. */
export function shopProductsMarkup(lang: Lang): string {
  const cards = shopCatalog.map((product) => {
    const priceNote = product.priceNote
      ? `\n    <p class="product-note">${escapeHtml(product.priceNote[lang])}</p>`
      : '';
    const deliverables = deliverablesMarkup(
      product.deliverables.map((d) => ({
        label: d.label[lang],
        value: d.value[lang],
      })),
      '    ',
    );
    return `  <article class="product-card">
    <span class="product-tag">${escapeHtml(product.tag[lang])}</span>
    <h3>${escapeHtml(product.title[lang])}</h3>
    <p class="product-price">$${product.price}</p>${priceNote}
    <p class="product-outcome">${escapeHtml(product.outcome[lang])}</p>
    <p class="product-description">${escapeHtml(product.description[lang])}</p>
    <p class="deliverables-title">${escapeHtml(DELIVERABLES_TITLE[lang])}</p>
${deliverables}
    <a class="btn" href="__WHATSAPP_URL__?text=${orderTokenFor(product)}">${escapeHtml(product.cta[lang])}</a>
  </article>`;
  });

  return `<div class="product-grid">
${cards.join('\n\n')}
</div>`;
}

/** The color-separation price cards, generated from the catalog. */
export function separationPricesMarkup(lang: Lang): string {
  const cards = separationPrices.map((price) => {
    const deliverables = deliverablesMarkup(
      price.deliverables.map((d) => ({
        label: d.label[lang],
        value: d.value[lang],
      })),
      '    ',
    );
    const featured = price.featured ? ' is-featured' : '';
    return `  <article class="price-card${featured}">
    <h3>${escapeHtml(price.title[lang])}</h3>
    <p class="price">${escapeHtml(price.price[lang])}</p>
    <p class="price-note">${escapeHtml(price.note[lang])}</p>
    <p class="deliverables-title">${escapeHtml(DELIVERABLES_TITLE[lang])}</p>
${deliverables}
  </article>`;
  });

  return `<div class="price-grid">
${cards.join('\n\n')}
</div>`;
}
