/**
 * Build-time JSON-LD for the inner pages.
 *
 * The structured data is generated from the same catalog that renders the
 * visible pages (see ./catalog.ts), so the prices and questions a search
 * engine or an AI model reads are the ones a visitor actually sees. The
 * blocks are injected at build time through the <!--include:schema--> marker.
 */

import {
  orderMessage,
  separationPrices,
  serviceFaqs,
  serviceMeta,
  shopCatalog,
  type FaqEntry,
  type Lang,
} from './catalog.ts';

export interface SchemaContext {
  /** Public origin, without a trailing slash. */
  origin: string;
  /** Clean route of the page ("/shop", "/ar/shop", ...). */
  route: string;
  /** Page language. */
  lang: Lang;
}

type Json = Record<string, unknown>;

const JSONLD_CONTEXT = 'https://schema.org';

function organizationId(ctx: SchemaContext): string {
  return `${ctx.origin}/#organization`;
}

function faqSchema(ctx: SchemaContext, faqs: FaqEntry[]): Json {
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'FAQPage',
    '@id': `${ctx.origin}${ctx.route}#faq`,
    inLanguage: ctx.lang,
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question[ctx.lang],
      acceptedAnswer: { '@type': 'Answer', text: faq.answer[ctx.lang] },
    })),
  };
}

function breadcrumbSchema(ctx: SchemaContext, name: string): Json {
  const home = ctx.lang === 'ar' ? '/ar/' : '/';
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'BreadcrumbList',
    '@id': `${ctx.origin}${ctx.route}#breadcrumb`,
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: ctx.lang === 'ar' ? 'الرئيسية' : 'Home',
        item: `${ctx.origin}${home}`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name,
        item: `${ctx.origin}${ctx.route}`,
      },
    ],
  };
}

function shopSchema(ctx: SchemaContext): Json {
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'ItemList',
    '@id': `${ctx.origin}${ctx.route}#products`,
    name:
      ctx.lang === 'ar'
        ? 'المتجر الرقمي — ملفات إنتاج جاهزة للمكبس'
        : 'Digital designs shop — press-ready production files',
    inLanguage: ctx.lang,
    numberOfItems: shopCatalog.length,
    itemListElement: shopCatalog.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Product',
        '@id': `${ctx.origin}${ctx.route}#${product.id}`,
        name: product.title[ctx.lang],
        // The outcome leads, the technical detail follows: the structured
        // data says the same thing the product card says.
        description: `${product.outcome[ctx.lang]} ${product.description[ctx.lang]}`,
        category: product.tag[ctx.lang],
        productType: ctx.lang === 'ar' ? 'تنزيل رقمي' : 'Digital download',
        brand: { '@id': organizationId(ctx) },
        url: `${ctx.origin}${ctx.route}`,
        offers: {
          '@type': 'Offer',
          price: product.price,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          url: `${ctx.origin}${ctx.route}`,
          seller: { '@id': organizationId(ctx) },
          itemCondition: 'https://schema.org/NewCondition',
        },
      },
    })),
  };
}

function separationSchema(ctx: SchemaContext): Json {
  const meta = serviceMeta['color-separation'];
  if (!meta) throw new Error('Missing service metadata for color-separation');
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'Service',
    '@id': `${ctx.origin}${ctx.route}#service`,
    name: meta.name[ctx.lang],
    serviceType: meta.serviceType[ctx.lang],
    description: meta.description[ctx.lang],
    provider: { '@id': organizationId(ctx) },
    areaServed: meta.areaServed[ctx.lang],
    url: `${ctx.origin}${ctx.route}`,
    inLanguage: ctx.lang,
    offers: separationPrices
      .filter((price) => price.amount)
      .map((price) => {
        const amount = price.amount!;
        const offer: Json = {
          '@type': 'Offer',
          name: price.title[ctx.lang],
          availability: 'https://schema.org/InStock',
          url: `${ctx.origin}${ctx.route}`,
        };
        // A price range is published as a priceSpecification, not a flat price.
        if (amount.min === amount.max) {
          offer.price = amount.max;
          offer.priceCurrency = 'USD';
        } else {
          offer.priceSpecification = {
            '@type': 'PriceSpecification',
            minPrice: amount.min,
            maxPrice: amount.max,
            priceCurrency: 'USD',
          };
        }
        return offer;
      }),
  };
}

function serviceSchema(ctx: SchemaContext, key: string): Json {
  const meta = serviceMeta[key];
  if (!meta) throw new Error(`Missing service metadata for ${key}`);
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'Service',
    '@id': `${ctx.origin}${ctx.route}#service`,
    name: meta.name[ctx.lang],
    serviceType: meta.serviceType[ctx.lang],
    description: meta.description[ctx.lang],
    provider: { '@id': organizationId(ctx) },
    areaServed: meta.areaServed[ctx.lang],
    url: `${ctx.origin}${ctx.route}`,
    inLanguage: ctx.lang,
  };
}

function webPageSchema(ctx: SchemaContext, name: string, description: string): Json {
  return {
    '@context': JSONLD_CONTEXT,
    '@type': 'WebPage',
    '@id': `${ctx.origin}${ctx.route}#webpage`,
    name,
    description,
    url: `${ctx.origin}${ctx.route}`,
    inLanguage: ctx.lang,
    isPartOf: { '@id': `${ctx.origin}/#website` },
    about: { '@id': organizationId(ctx) },
  };
}

/**
 * Routes whose own page publishes a Service (plus the FAQs it answers).
 * Kept next to the generator so a new service page cannot ship without its
 * structured data — the launch checks assert each of these emits Service,
 * FAQPage (when it has questions), and BreadcrumbList.
 */
export const SERVICE_PAGE_KEYS = new Set([
  'custom-t-shirt-printing',
  'screen-printing',
  'graphic-design',
  'garment-design',
]);

/** The JSON-LD blocks for one page (empty for pages that keep their own). */
export function pageSchema(ctx: SchemaContext): Json[] {
  const route = ctx.route.replace(/\/$/, '') || '/';
  const key = route.replace(/^\/ar/, '').replace(/^\//, '');

  if (key === 'shop')
    return [
      shopSchema(ctx),
      breadcrumbSchema(ctx, ctx.lang === 'ar' ? 'المتجر الرقمي' : 'Digital shop'),
    ];
  if (key === 'color-separation') {
    return [
      separationSchema(ctx),
      breadcrumbSchema(ctx, ctx.lang === 'ar' ? 'فصل الألوان' : 'Color separation'),
    ];
  }
  if (SERVICE_PAGE_KEYS.has(key)) {
    const meta = serviceMeta[key];
    const faqs = serviceFaqs[key] ?? [];
    const name = meta ? meta.name[ctx.lang] : '';
    return [
      serviceSchema(ctx, key),
      ...(faqs.length > 0 ? [faqSchema(ctx, faqs)] : []),
      breadcrumbSchema(ctx, name),
    ];
  }
  if (key === 'printing-guide') {
    return [
      webPageSchema(
        ctx,
        ctx.lang === 'ar' ? 'دليل طباعة التيشيرتات المجاني' : 'Free T-Shirt Printing Guide',
        ctx.lang === 'ar'
          ? 'دليل مجاني من 4 صفحات: سلك سكرين وDTF وDTG وفينيل، مع طريقة تجهيز الملف وجدول مقارنة.'
          : 'A free 4-page guide: screen printing, DTF, DTG, and vinyl, with artwork preparation tips and a comparison table.',
      ),
      breadcrumbSchema(ctx, ctx.lang === 'ar' ? 'دليل الطباعة المجاني' : 'Free printing guide'),
    ];
  }
  if (key === 'terms' || key === 'privacy') {
    const name =
      key === 'terms'
        ? ctx.lang === 'ar'
          ? 'شروط الاستخدام'
          : 'Terms of use'
        : ctx.lang === 'ar'
          ? 'الخصوصية'
          : 'Privacy';
    return [webPageSchema(ctx, name, name), breadcrumbSchema(ctx, name)];
  }
  return [];
}

/** The pre-filled WhatsApp message used by the shop order buttons. */
export { orderMessage };
