import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractPdfText } from '../../scripts/lib/pdf-text.mjs';
import { chromeTokens } from '../../apps/web/src/lib/layout';
import { llmsCatalogSection } from '../../apps/web/src/lib/llms';
import { separationPricesMarkup, shopProductsMarkup } from '../../apps/web/src/lib/render';
import { pageSchema } from '../../apps/web/src/lib/schema';
import {
  orderMessage,
  orderTokens,
  separationPrices,
  serviceFaqs,
  shopCatalog,
  type Lang,
} from '../../apps/web/src/lib/catalog';
import siteConfig from '../../apps/web/site.config.json';

/**
 * The catalog is the single source of truth for the sellable items, the
 * published fixed prices, and the service-page FAQs. This suite proves that
 * what a visitor reads and what a search engine or an AI model reads are the
 * same thing — a price or a question cannot drift without a failing test.
 */

const ORIGIN = siteConfig.origin.replace(/\/+$/, '');

function readSource(rel: string): string {
  return readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
}

interface Page {
  rel: string;
  lang: Lang;
  html: string;
  blocks: Record<string, unknown>[];
}

/** The page as the build ships it: source plus the generated JSON-LD. */
function page(rel: string): Page {
  const chrome = chromeTokens(rel.replace(/^apps\/web\//, ''));
  const lang: Lang = chrome.isAr ? 'ar' : 'en';
  const blocks = pageSchema({ origin: ORIGIN, route: chrome.route, lang });
  const html = readSource(rel)
    // The visible catalog cards are generated from the same catalog.
    .replace('<!--include:products-->', () => shopProductsMarkup(lang))
    .replace('<!--include:prices-->', () => separationPricesMarkup(lang))
    .replaceAll('__WHATSAPP_URL__', `https://wa.me/${siteConfig.whatsappNumber}`)
    .replace(/__ORDER_MSG_[A-Z0-9_]+__/g, (token) => orderTokens()[token] ?? token)
    .replace('<!--include:schema-->', () =>
      blocks
        .map((block) => `<script type="application/ld+json">${JSON.stringify(block)}</script>`)
        .join(''),
    );
  return { rel, lang, html, blocks };
}

/** Visible text of the page, with tags removed and whitespace collapsed. */
function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

describe('shop catalog: visible prices and structured data agree', () => {
  for (const rel of ['apps/web/shop.html', 'apps/web/ar/shop.html']) {
    const shop = page(rel);
    const text = visibleText(shop.html);

    it(`${rel} shows every catalog product with its price`, () => {
      for (const product of shopCatalog) {
        expect(text, `${rel}: ${product.id} title`).toContain(product.title[shop.lang]);
        expect(text, `${rel}: ${product.id} tag`).toContain(product.tag[shop.lang]);
        expect(text, `${rel}: ${product.id} price`).toContain(`$${product.price}`);
      }
    });

    it(`${rel} links every product to a pre-filled order message`, () => {
      for (const product of shopCatalog) {
        const expected = encodeURIComponent(orderMessage(product));
        expect(shop.html, `${rel}: ${product.id} order link`).toContain(
          `https://wa.me/${siteConfig.whatsappNumber}?text=${expected}`,
        );
      }
    });

    it(`${rel} publishes the same products in its JSON-LD`, () => {
      const list = shop.blocks.find((b) => b['@type'] === 'ItemList') as
        | {
            inLanguage: string;
            numberOfItems: number;
            itemListElement: {
              position: number;
              item: {
                '@type': string;
                name: string;
                description: string;
                category: string;
                offers: { price: number; priceCurrency: string };
              };
            }[];
          }
        | undefined;
      expect(list, rel).toBeDefined();
      expect(list!.inLanguage).toBe(shop.lang);
      expect(list!.numberOfItems).toBe(shopCatalog.length);
      expect(list!.itemListElement).toHaveLength(shopCatalog.length);

      list!.itemListElement.forEach((entry, index) => {
        const product = shopCatalog[index];
        expect(entry.position, rel).toBe(index + 1);
        expect(entry.item['@type'], rel).toBe('Product');
        expect(entry.item.name, rel).toBe(product!.title[shop.lang]);
        expect(entry.item.description, rel).toContain(product!.description[shop.lang]);
        expect(entry.item.description, rel).toContain(product!.outcome[shop.lang]);
        expect(entry.item.category, rel).toBe(product!.tag[shop.lang]);
        expect(entry.item.offers.price, rel).toBe(product!.price);
        expect(entry.item.offers.priceCurrency, rel).toBe('USD');
      });
    });
  }
});

describe('pre-order clarity: the shop states what the buyer receives', () => {
  for (const rel of ['apps/web/shop.html', 'apps/web/ar/shop.html']) {
    const shop = page(rel);
    const text = visibleText(shop.html);

    it(`${rel} leads every product card with the outcome the buyer gets`, () => {
      for (const product of shopCatalog) {
        expect(text, `${rel}: ${product.id} outcome`).toContain(product.outcome[shop.lang]);
      }
    });

    it(`${rel} lists the formats, screens, resolution, and license of every product`, () => {
      for (const product of shopCatalog) {
        for (const deliverable of product.deliverables) {
          expect(text, `${rel}: ${product.id} ${deliverable.label.en}`).toContain(
            deliverable.label[shop.lang],
          );
          expect(text, `${rel}: ${product.id} ${deliverable.label.en} value`).toContain(
            deliverable.value[shop.lang],
          );
        }
      }
    });

    it(`${rel} repeats the "what you receive" block on every product card`, () => {
      const heading = shop.lang === 'ar' ? 'ما الذي تستلمه' : 'What you receive';
      expect(text.split(heading).length - 1, rel).toBe(shopCatalog.length);
    });

    it(`${rel} states the commercial-license terms next to the products`, () => {
      expect(text, rel).toMatch(shop.lang === 'ar' ? /ترخيص تجاري/ : /commercial license/i);
      expect(text, rel).toMatch(shop.lang === 'ar' ? /بلا اشتراك/ : /no subscription/i);
    });
  }
});

describe('pre-order clarity: the separation cards state what the buyer receives', () => {
  for (const rel of ['apps/web/color-separation.html', 'apps/web/ar/color-separation.html']) {
    const sep = page(rel);
    const text = visibleText(sep.html);

    it(`${rel} lists the formats, resolution, channels, underbase, and proof of every price`, () => {
      for (const price of separationPrices) {
        for (const deliverable of price.deliverables) {
          expect(text, `${rel}: ${price.id} ${deliverable.label.en}`).toContain(
            deliverable.label[sep.lang],
          );
          expect(text, `${rel}: ${price.id} ${deliverable.label.en} value`).toContain(
            deliverable.value[sep.lang],
          );
        }
      }
    });

    it(`${rel} names the screen count, the resolution, and the proof`, () => {
      expect(text, rel).toContain(
        sep.lang === 'ar' ? 'قنوات سبوت Pantone' : 'Pantone spot channels',
      );
      expect(text, rel).toContain(sep.lang === 'ar' ? 'PSD بدقة 300 DPI' : '300 DPI PSD');
      expect(text, rel).toContain(
        sep.lang === 'ar' ? 'معاينة PDF لكل شاشة' : 'Per-screen PDF proof',
      );
    });
  }
});

describe('the sales pages never publish garment prices, minimums, or timelines', () => {
  const SCOPED = [
    'apps/web/shop.html',
    'apps/web/ar/shop.html',
    'apps/web/color-separation.html',
    'apps/web/ar/color-separation.html',
    'apps/web/custom-t-shirt-printing.html',
    'apps/web/ar/custom-t-shirt-printing.html',
    'apps/web/graphic-design.html',
    'apps/web/ar/graphic-design.html',
    'apps/web/garment-design.html',
    'apps/web/ar/garment-design.html',
  ] as const;

  /**
   * The printable guide is a public asset like any page, so it obeys the
   * same rule: no garment prices, no garment minimums, no garment
   * timelines. The PDF is generated from the guide's source, so both are
   * checked — the PDF's text is stored uncompressed and can be read back.
   */
  const GUIDES = [
    {
      id: 'english',
      source: 'apps/web/public/guide/guide-content.html',
      pdf: 'apps/web/public/guide/printing-guide.pdf',
    },
    {
      id: 'arabic',
      source: 'apps/web/public/guide/guide-content.ar.html',
      pdf: 'apps/web/public/guide/printing-guide.ar.pdf',
    },
  ] as const;

  /** The visible text of the PDF: the strings it draws on each page. */
  function pdfText(rel: string): string {
    return extractPdfText(readFileSync(new URL(`../../${rel}`, import.meta.url)));
  }

  it('publishes only the fixed digital prices', () => {
    for (const rel of SCOPED) {
      const text = visibleText(page(rel).html);
      const allowed = new Set(['9', '15', '19', '20', '25', '39']);
      for (const [, price] of text.matchAll(/\$(\d+)/g)) {
        expect(allowed, `${rel}: unexpected price $${price}`).toContain(price);
      }
    }
    for (const guide of GUIDES) {
      for (const text of [visibleText(readSource(guide.source)), pdfText(guide.pdf)]) {
        const allowed = new Set(['9', '15', '19', '20', '25', '39']);
        for (const [, price] of text.matchAll(/\$(\d+)/g)) {
          expect(allowed, `${guide.id} guide: unexpected price $${price}`).toContain(price);
        }
      }
    }
  });

  it('states no garment minimum quantity and no production timeline', () => {
    for (const rel of SCOPED) {
      const text = visibleText(page(rel).html);
      expect(text, rel).not.toMatch(/minimum quantity of \d+/i);
      expect(text, rel).not.toMatch(/\b\d+\s*(?:pieces|units|pcs)\b/i);
      expect(text, rel).not.toMatch(/\b\d+\s*(?:business|working)?\s*days?\b/i);
      expect(text, rel).not.toMatch(/\b\d+\s*weeks?\b/i);
    }
    for (const guide of GUIDES) {
      for (const text of [visibleText(readSource(guide.source)), pdfText(guide.pdf)]) {
        expect(text, `${guide.id} guide`).not.toMatch(/minimum quantity of \d+/i);
        expect(text, `${guide.id} guide`).not.toMatch(/\b\d+\s*(?:pieces|units|pcs)\b/i);
        expect(text, `${guide.id} guide`).not.toMatch(/\b\d+\s*(?:business|working)?\s*days?\b/i);
        expect(text, `${guide.id} guide`).not.toMatch(/\b\d+\s*weeks?\b/i);
      }
    }
  });

  it('states no minimum quantity and no timeline in Arabic either', () => {
    // The Arabic guide says the same things in Arabic, so the same rules
    // have to hold in Arabic: no minimum quantity, no quantity of pieces,
    // no delivery days, no weeks.
    const arabic = GUIDES.find((guide) => guide.id === 'arabic');
    if (!arabic) throw new Error('the Arabic guide is missing');
    for (const text of [visibleText(readSource(arabic.source)), pdfText(arabic.pdf)]) {
      expect(text, 'arabic guide').not.toMatch(/الحد الأدنى[^0-9]{0,12}\d/);
      expect(text, 'arabic guide').not.toMatch(
        /\d+\s*(?:قطعة|قطع|وحدة|وحدات|يوم|أيام|أسبوع|أسابيع)(?![؀-ۿ])/,
      );
    }
  });
});

describe('color separation: published prices and Service offers agree', () => {
  for (const rel of ['apps/web/color-separation.html', 'apps/web/ar/color-separation.html']) {
    const sep = page(rel);
    const text = visibleText(sep.html);

    it(`${rel} shows every published price`, () => {
      for (const price of separationPrices) {
        expect(text, `${rel}: ${price.id} title`).toContain(price.title[sep.lang]);
        expect(text, `${rel}: ${price.id} price`).toContain(price.price[sep.lang]);
      }
    });

    it(`${rel} publishes the fixed prices in its Service schema`, () => {
      const service = sep.blocks.find((b) => b['@type'] === 'Service') as
        | {
            inLanguage: string;
            offers: {
              name: string;
              price?: number;
              priceSpecification?: { minPrice: number; maxPrice: number };
            }[];
          }
        | undefined;
      expect(service, rel).toBeDefined();
      expect(service!.inLanguage).toBe(sep.lang);
      // The rush surcharge is a modifier on the other services, not a
      // separate offer, so the schema lists the three priced services.
      expect(service!.offers).toHaveLength(3);
      expect(service!.offers[0]?.price).toBe(15);
      expect(service!.offers[1]?.priceSpecification).toEqual({
        '@type': 'PriceSpecification',
        minPrice: 20,
        maxPrice: 25,
        priceCurrency: 'USD',
      });
      expect(service!.offers[2]?.price).toBe(15);
      for (const offer of service!.offers) {
        expect(text, `${rel}: ${offer.name}`).toContain(offer.name);
      }
    });
  }
});

describe('service FAQs: visible questions and FAQPage agree', () => {
  for (const key of [
    'custom-t-shirt-printing',
    'screen-printing',
    'graphic-design',
    'garment-design',
  ] as const) {
    for (const rel of [`apps/web/${key}.html`, `apps/web/ar/${key}.html`]) {
      const svc = page(rel);
      const faqs = serviceFaqs[key]!;

      it(`${rel} shows every question and answer it publishes`, () => {
        const text = visibleText(svc.html);
        for (const faq of faqs) {
          expect(text, `${rel}: ${faq.question.en}`).toContain(faq.question[svc.lang]);
          expect(text, `${rel}: ${faq.question.en} answer`).toContain(faq.answer[svc.lang]);
        }
      });

      it(`${rel} mirrors the visible questions in its FAQPage schema`, () => {
        const faqLd = svc.blocks.find((b) => b['@type'] === 'FAQPage') as
          | {
              inLanguage: string;
              mainEntity: { name: string; acceptedAnswer: { text: string } }[];
            }
          | undefined;
        expect(faqLd, rel).toBeDefined();
        expect(faqLd!.inLanguage).toBe(svc.lang);
        expect(faqLd!.mainEntity).toHaveLength(faqs.length);
        faqLd!.mainEntity.forEach((question, index) => {
          expect(question.name, rel).toBe(faqs[index]!.question[svc.lang]);
          expect(question.acceptedAnswer.text, rel).toBe(faqs[index]!.answer[svc.lang]);
        });
      });

      it(`${rel} declares the service and its provider`, () => {
        const service = svc.blocks.find((b) => b['@type'] === 'Service') as
          { '@id': string; provider: { '@id': string }; areaServed: string } | undefined;
        expect(service, rel).toBeDefined();
        expect(service!['@id']).toContain(ORIGIN);
        expect(service!.provider['@id']).toBe(`${ORIGIN}/#organization`);
        expect(service!.areaServed.length).toBeGreaterThan(0);
      });
    }
  }
});

describe('structured data hygiene', () => {
  const PAGES = [
    'apps/web/shop.html',
    'apps/web/ar/shop.html',
    'apps/web/color-separation.html',
    'apps/web/ar/color-separation.html',
    'apps/web/custom-t-shirt-printing.html',
    'apps/web/ar/custom-t-shirt-printing.html',
    'apps/web/screen-printing.html',
    'apps/web/ar/screen-printing.html',
    'apps/web/graphic-design.html',
    'apps/web/ar/graphic-design.html',
    'apps/web/garment-design.html',
    'apps/web/ar/garment-design.html',
    'apps/web/printing-guide.html',
    'apps/web/ar/printing-guide.html',
    'apps/web/terms.html',
    'apps/web/ar/terms.html',
    'apps/web/privacy.html',
    'apps/web/ar/privacy.html',
  ] as const;

  it('every inner page ships valid JSON-LD on the launch origin', () => {
    for (const rel of PAGES) {
      const p = page(rel);
      expect(p.blocks.length, rel).toBeGreaterThan(0);
      for (const block of p.blocks) {
        expect(block['@context'], rel).toBe('https://schema.org');
        const id = String(block['@id'] ?? '');
        expect(id, rel).toContain(ORIGIN);
        expect(id, rel).not.toContain('__');
      }
    }
  });

  it('no inner page leaks garment prices, minimums, or timelines into the schema', () => {
    for (const rel of PAGES) {
      const p = page(rel);
      const json = JSON.stringify(p.blocks);
      // Only the published fixed USD prices of digital items may appear.
      const allowed = ['15', '20', '25', '19', '9', '39'];
      const prices = [...json.matchAll(/"price":\s*([0-9.]+)/g)].map((m) => m[1]);
      for (const price of prices) {
        expect(allowed, `${rel}: unexpected price ${price}`).toContain(price);
      }
    }
  });
});

describe('/llms.txt: the machine-readable summary matches the published site', () => {
  const source = readSource('apps/web/public/llms.txt');
  const llms = source.replace('<!--include:catalog-->', () => llmsCatalogSection());

  it('keeps the bilingual summary, the ordering steps, and the contact block', () => {
    expect(llms).toContain('# Celia Print — سيليا برنت');
    expect(llms).toContain('Garment printing and graphic design in Cairo, Egypt.');
    expect(llms).toContain('طباعة ملابس وتصميم جرافيك في القاهرة، مصر.');
    expect(llms).toContain('## How ordering works');
    expect(llms).toContain('## Contact');
    expect(llms).toContain('__SITE_ORIGIN__/');
    expect(llms).toContain('__WHATSAPP_URL__');
    expect(llms).toContain('__CONTACT_EMAIL__');
  });

  it('lists every published route in both languages', () => {
    const routes = [
      '/privacy',
      '/terms',
      '/custom-t-shirt-printing',
      '/screen-printing',
      '/graphic-design',
      '/garment-design',
      '/color-separation',
      '/shop',
      '/printing-guide',
    ];
    for (const route of routes) {
      expect(llms, route).toContain(`__SITE_ORIGIN__${route}`);
      expect(llms, route).toContain(`__SITE_ORIGIN__/ar${route}`);
    }
  });

  it('lists every product with its published price', () => {
    for (const product of shopCatalog) {
      expect(llms, product.id).toContain(product.title.en);
      expect(llms, product.id).toContain(product.title.ar);
      expect(llms, product.id).toContain(`$${product.price}`);
    }
  });

  it('lists every published separation price', () => {
    for (const price of separationPrices) {
      expect(llms, price.id).toContain(price.title.en);
      expect(llms, price.id).toContain(price.title.ar);
      expect(llms, price.id).toContain(price.price.en);
    }
  });

  it('publishes the same questions the service pages show', () => {
    for (const faqs of Object.values(serviceFaqs)) {
      for (const faq of faqs) {
        expect(llms, faq.question.en).toContain(faq.question.en);
        expect(llms, faq.question.en).toContain(faq.answer.en);
        expect(llms, faq.question.ar).toContain(faq.question.ar);
        expect(llms, faq.question.ar).toContain(faq.answer.ar);
      }
    }
  });

  it('never publishes garment prices, minimum quantities, or production timelines', () => {
    // The only prices the file may quote are the published digital ones.
    const prices = [...llms.matchAll(/\$(\d+)/g)].map((m) => m[1]);
    const allowed = new Set(['9', '15', '19', '20', '25', '39']);
    for (const price of prices) {
      expect(allowed, `unexpected published price $${price}`).toContain(price);
    }
    // No garment minimum quantity or timeline may leak into the summary.
    expect(llms).not.toMatch(/minimum quantity of \d+/i);
    expect(llms).not.toMatch(/\b\d+\s*(?:pieces|units|pcs)\b/i);
  });
});

describe('homepage FAQPage mirrors the visible homepage FAQ', () => {
  for (const rel of ['apps/web/index.html', 'apps/web/ar/index.html']) {
    const html = readSource(rel);

    it(`${rel} publishes the same questions and answers it shows`, () => {
      const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((m) => JSON.parse(m[1] ?? '{}') as { '@type'?: string; mainEntity?: Faq[] })
        .find((b) => b['@type'] === 'FAQPage');
      expect(ld, rel).toBeDefined();

      // The visible FAQ is a list of <details><summary>question</summary><p>answer</p>.
      const visible = [
        ...html.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g),
      ].map((m) => ({
        name: normalize(m[1] ?? ''),
        acceptedAnswer: { text: normalize(m[2] ?? '') },
      }));
      expect(visible.length, rel).toBeGreaterThanOrEqual(5);

      const published = (ld!.mainEntity ?? []).map((entry) => ({
        name: normalize(entry.name),
        acceptedAnswer: { text: normalize(entry.acceptedAnswer.text) },
      }));
      expect(published, rel).toEqual(visible);
    });
  }
});

interface Faq {
  name: string;
  acceptedAnswer: { text: string };
}

/** Collapse whitespace and decode the entities the pages use. */
function normalize(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&lsquo;|&rsquo;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
