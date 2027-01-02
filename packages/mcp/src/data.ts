/**
 * Read-only adaptations of the website's own data single sources
 * (apps/web/src/lib/catalog.ts, advisor.ts, i18n dictionaries and
 * site.config.json) for the MCP server and the AI assistant prompt.
 *
 * Nothing here duplicates facts: prices, FAQs, services, techniques, and
 * contact values are shaped from the same modules that render the public
 * pages, so MCP answers and assistant answers can never drift from what a
 * visitor reads. Garment-printing prices, minimum quantities, and timelines
 * are never published anywhere in the site data, so they cannot leak here
 * either — tools return the "confirmed in writing" guidance instead.
 */
import {
  separationPrices,
  serviceFaqs,
  serviceMeta,
  shopCatalog,
  type Bilingual,
} from '../../../apps/web/src/lib/catalog';
import {
  recommendTechniques,
  TECHNIQUE_IDS,
  type TechniqueId,
} from '../../../apps/web/src/lib/advisor';
import {
  DESIGN_STATUS_IDS,
  GARMENT_IDS,
  type DesignStatusId,
  type GarmentId,
} from '../../../apps/web/src/lib/lead';
import { dictFor, type Lang } from '../../../apps/web/src/lib/i18n';
import siteConfig from '../../../apps/web/site.config.json';

export { DESIGN_STATUS_IDS, GARMENT_IDS, TECHNIQUE_IDS };
export type { DesignStatusId, GarmentId, Lang, TechniqueId };

const ORIGIN = siteConfig.origin.replace(/\/$/, '');

function pageUrl(lang: Lang, path: string): string {
  return lang === 'ar' ? `${ORIGIN}/ar/${path}` : `${ORIGIN}/${path}`;
}

function homeUrl(lang: Lang): string {
  return lang === 'ar' ? `${ORIGIN}/ar/` : `${ORIGIN}/`;
}

export interface ServiceInfo {
  id: string;
  name: string;
  serviceType: string;
  description: string;
  areaServed: string;
  url: string;
}

/** The five published services, in the visitor's language, with page URLs. */
export function listServices(lang: Lang): ServiceInfo[] {
  return Object.values(serviceMeta).map((meta) => ({
    id: meta.id,
    name: meta.name[lang],
    serviceType: meta.serviceType[lang],
    description: meta.description[lang],
    areaServed: meta.areaServed[lang],
    url: pageUrl(lang, meta.id),
  }));
}

export interface TechniqueInfo {
  id: TechniqueId;
  name: string;
  /** One-line "why it fits" guidance, from the same copy as the advisor. */
  why: string;
}

/** The eight confirmed print techniques (DTG included), with advisor copy. */
export function listTechniques(lang: Lang): TechniqueInfo[] {
  const dict = dictFor(lang);
  return TECHNIQUE_IDS.map((id) => ({
    id,
    name: dict[`technique.${id}`] ?? id,
    why: dict[`technique.${id}.why`] ?? '',
  }));
}

export interface Recommendation {
  garment: GarmentId;
  quantity: string;
  techniques: TechniqueInfo[];
  /** i18n key for an extra note (design help), or null. */
  noteKey: string | null;
  note: string | null;
  disclaimer: string;
}

/** Technique guidance for a garment/quantity pair — the advisor's own rules. */
export function recommendTechnique(
  lang: Lang,
  garment: GarmentId,
  quantity: string,
  designStatus: DesignStatusId,
): Recommendation {
  const dict = dictFor(lang);
  const result = recommendTechniques({ garment, quantity, designStatus });
  const byId = new Map(listTechniques(lang).map((info) => [info.id, info]));
  return {
    garment,
    quantity,
    techniques: result.techniques
      .map((id) => byId.get(id))
      .filter((info): info is TechniqueInfo => info !== undefined),
    noteKey: result.noteKey,
    note: result.noteKey ? (dict[result.noteKey] ?? null) : null,
    disclaimer: dict['advisor.disclaimer'] ?? '',
  };
}

export interface DigitalPrices {
  shop: {
    id: string;
    titles: Bilingual;
    tag: Bilingual;
    priceUsd: number;
    currency: 'USD';
    priceNote: Bilingual | null;
    url: string;
  }[];
  separation: {
    id: string;
    titles: Bilingual;
    price: Bilingual;
    note: Bilingual;
    url: string;
  }[];
}

/**
 * The only published prices on the site: fixed-USD digital items (shop
 * designs) and color-separation services. Garment printing has no published
 * prices by design — see getQuoteGuidance.
 */
export function getDigitalPrices(lang: Lang): DigitalPrices {
  return {
    shop: shopCatalog.map((product) => ({
      id: product.id,
      titles: product.title,
      tag: product.tag,
      priceUsd: product.price,
      currency: 'USD' as const,
      priceNote: product.priceNote ?? null,
      url: `${pageUrl(lang, 'shop')}#${product.id}`,
    })),
    separation: separationPrices.map((item) => ({
      id: item.id,
      titles: item.title,
      price: item.price,
      note: item.note,
      url: pageUrl(lang, 'color-separation'),
    })),
  };
}

/** One-line price facts for AI prompts, e.g. "Spot color separation — $15". */
export function digitalPriceLines(lang: Lang): string[] {
  const lines: string[] = [];
  for (const item of separationPrices) {
    lines.push(`${item.title[lang]} — ${item.price[lang]} (${item.note[lang]})`);
  }
  for (const product of shopCatalog) {
    lines.push(`${product.title[lang]} — $${product.price}`);
  }
  return lines;
}

export interface FaqInfo {
  page: string;
  question: string;
  answer: string;
  url: string;
}

function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
}

/** Search the published service FAQs (both languages are searched). */
export function searchFaqs(query: string, lang: Lang): FaqInfo[] {
  const needle = normalizeForSearch(query).trim();
  const matches: FaqInfo[] = [];
  for (const [page, entries] of Object.entries(serviceFaqs)) {
    for (const entry of entries) {
      const info: FaqInfo = {
        page,
        question: entry.question[lang],
        answer: entry.answer[lang],
        url: pageUrl(lang, page),
      };
      const haystack = normalizeForSearch(
        `${entry.question.en} ${entry.question.ar} ${entry.answer.en} ${entry.answer.ar}`,
      );
      if (!needle || haystack.includes(needle)) matches.push(info);
    }
  }
  return matches;
}

export interface ContactInfo {
  email: string;
  whatsappDisplay: string;
  whatsappUrl: string;
  website: string;
  homeUrl: string;
  location: Bilingual;
}

/** Public contact channels and the website itself. */
export function getContact(lang: Lang): ContactInfo {
  const digits = siteConfig.whatsappNumber.replace(/\D/g, '');
  return {
    email: siteConfig.email,
    whatsappDisplay: siteConfig.whatsappDisplay,
    whatsappUrl: `https://wa.me/${digits}`,
    website: ORIGIN,
    homeUrl: homeUrl(lang),
    location: { en: 'Cairo, Egypt', ar: 'القاهرة، مصر' },
  };
}

export interface QuoteGuidance {
  steps: { en: string; ar: string }[];
  /** The rule that governs every garment order on this site. */
  pricingRule: Bilingual;
  contact: ContactInfo;
}

/**
 * How ordering works. Pricing, minimum quantities, and timelines are never
 * published; they are confirmed with the customer in writing per order.
 */
export function getQuoteGuidance(lang: Lang): QuoteGuidance {
  return {
    steps: [
      {
        en: 'Send the idea and the approximate quantity (quote form, WhatsApp, or email).',
        ar: 'أرسل الفكرة والكمية التقريبية (نموذج العرض أو واتساب أو البريد).',
      },
      {
        en: 'Discuss the design, garment, fabric, technique, colors, print positions, and sizes. Price and timeline are confirmed in writing.',
        ar: 'نناقش التصميم والقطعة والخامة والتقنية والألوان ومواضع الطباعة والمقاسات. ويُؤكَّد السعر والمدة كتابةً.',
      },
      {
        en: 'Approve the final design — production never starts before approval.',
        ar: 'اعتمد التصميم النهائي — لا يبدأ الإنتاج أبدًا قبل الاعتماد.',
      },
      {
        en: 'Production, with the agreed technique.',
        ar: 'الإنتاج بالتقنية المتفق عليها.',
      },
      {
        en: 'Pickup or delivery, agreed when the order is confirmed.',
        ar: 'الاستلام أو التوصيل، ويُتفق عليه عند تأكيد الطلب.',
      },
    ],
    pricingRule: {
      en: 'Garment-printing prices, minimum quantities, and production timelines are never published on the website. They depend on the garment, technique, number of colors, print positions, and quantity, and are confirmed with the customer in writing before production.',
      ar: 'أسعار طباعة الملابس والحد الأدنى للكميات ومدد التنفيذ لا تُنشر أبدًا على الموقع. فهي تتوقف على القطعة والتقنية وعدد الألوان ومواضع الطباعة والكمية، وتُؤكَّد مع العميل كتابةً قبل الإنتاج.',
    },
    contact: getContact(lang),
  };
}
