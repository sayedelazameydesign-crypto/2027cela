/**
 * The machine-readable summary published at /llms.txt.
 *
 * The product list, the published prices, and the frequently asked questions
 * are generated from the same catalog that renders the visible pages and the
 * JSON-LD, so /llms.txt can never quote a price or a question that the site
 * does not actually publish.
 */

import { separationPrices, serviceFaqs, serviceMeta, shopCatalog, type Lang } from './catalog.ts';

/** A short bilingual label for the language of a catalog entry. */
function langLabel(lang: Lang): string {
  return lang === 'ar' ? 'العربية' : 'English';
}

/** The fixed-price digital items, with both language titles. */
function productsSection(): string {
  const lines = shopCatalog.map(
    (product) =>
      `- ${product.title.en} / ${product.title.ar} — $${product.price} (${product.tag.en} / ${product.tag.ar}) — ${
        product.priceNote ? `${product.priceNote.en} / ${product.priceNote.ar}; ` : ''
      }${product.outcome.en} / ${product.outcome.ar} — ${product.description.en} — includes: ${deliverables(
        product.deliverables,
        'en',
      )} — يشمل: ${deliverables(product.deliverables, 'ar')}`,
  );
  return lines.join('\n');
}

/** The published color-separation prices. */
function separationSection(): string {
  const lines = separationPrices.map(
    (price) =>
      `- ${price.title.en} / ${price.title.ar} — ${price.price.en} — ${price.note.en} / ${price.note.ar} — includes: ${deliverables(
        price.deliverables,
        'en',
      )} — يشمل: ${deliverables(price.deliverables, 'ar')}`,
  );
  return lines.join('\n');
}

/** The "what you receive" specs of one entry, as a single line. */
function deliverables(
  rows: { label: { en: string; ar: string }; value: { en: string; ar: string } }[],
  lang: Lang,
): string {
  return rows.map((row) => `${row.label[lang]}: ${row.value[lang]}`).join('; ');
}

/** The service descriptions, taken from the Service schema metadata. */
function servicesSection(): string {
  const keys = [
    'custom-t-shirt-printing',
    'screen-printing',
    'graphic-design',
    'garment-design',
    'color-separation',
  ] as const;
  const lines = keys.map((key) => {
    const meta = serviceMeta[key];
    if (!meta) return '';
    return `- ${meta.name.en} / ${meta.name.ar} — ${meta.serviceType.en} / ${meta.serviceType.ar} — area served: ${meta.areaServed.en} / ${meta.areaServed.ar}`;
  });
  return lines.filter(Boolean).join('\n');
}

/** The published questions, grouped by the page that answers them. */
function faqSection(): string {
  const pages = [
    ['custom-t-shirt-printing', 'Custom t-shirt printing', 'طباعة تيشيرتات مخصصة'],
    ['screen-printing', 'Screen printing', 'سلك سكرين'],
    ['graphic-design', 'Garment graphic design', 'تصميم جرافيك للملابس'],
    ['garment-design', 'Garment design', 'تصميم ملابس'],
  ] as const;
  const blocks: string[] = [];
  for (const [key, enTitle, arTitle] of pages) {
    const faqs = serviceFaqs[key] ?? [];
    if (faqs.length === 0) continue;
    const questions = faqs
      .map(
        (faq) =>
          `- Q (${langLabel('en')}): ${faq.question.en} — A: ${faq.answer.en}\n- Q (${langLabel('ar')}): ${faq.question.ar} — A: ${faq.answer.ar}`,
      )
      .join('\n');
    blocks.push(`### ${enTitle} / ${arTitle}\n\n${questions}`);
  }
  return blocks.join('\n\n');
}

/**
 * The generated part of /llms.txt. The file itself carries the prose; this
 * replaces the <!--include:catalog--> marker so every price and question it
 * quotes comes from the shared catalog.
 */
export function llmsCatalogSection(): string {
  return [
    '## Fixed-price digital items',
    '',
    'These are the only published prices on the website. Every item is a digital download with a commercial license; ordering and payment are arranged manually over WhatsApp or email.',
    '',
    'What a buyer receives with every item: open, editable source files (AI, EPS, SVG, or PDF), named Pantone spot screens with the white underbase already built, print-ready resolution, and a commercial license — one payment, no subscription, no per-print fee. The "includes" list under each item below is the same list the product cards show.',
    '',
    productsSection(),
    '',
    '## Color separation prices',
    '',
    'Press-ready separation files for print shops worldwide, delivered in 12–24 hours. The first separation is free for new print shops.',
    '',
    separationSection(),
    '',
    '## Services',
    '',
    servicesSection(),
    '',
    '## Frequently asked questions',
    '',
    faqSection(),
  ].join('\n');
}
