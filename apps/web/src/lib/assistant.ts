/**
 * On-page smart-assistant engine: deterministic, rule-based answers in the
 * visitor's language, built from the same data the pages render (i18n copy,
 * techniques, site config, and — when loaded — the catalog prices).
 *
 * It runs entirely in the browser: nothing is sent or stored. The hosted
 * Cloudflare Worker (workers/assistant) uses this same engine as its
 * fallback when Workers AI is unavailable, so the assistant keeps answering
 * even before the AI endpoint is activated (VITE_ASSISTANT_ENDPOINT).
 *
 * Deliberately NO invented order facts: garment prices, minimum quantities,
 * and timelines are never stated as numbers — the answers say they are
 * confirmed in writing per order, exactly like the visible site copy. The
 * only prices quoted are the catalog's fixed-USD digital items.
 */
import { recommendTechniques, TECHNIQUE_IDS, type TechniqueId } from './advisor';
import { parseQuantityNumbers, type GarmentId } from './lead';
import { t, type Dict, type Lang } from './i18n';
import type { SeparationPrice, ShopProduct } from './catalog';
import siteConfig from '../../site.config.json';

/** Catalog slices the engine needs to quote the published digital prices. */
export interface AssistantCatalogData {
  separationPrices: SeparationPrice[];
  shopCatalog: ShopProduct[];
}

export type AssistantIntent =
  | 'greeting'
  | 'thanks'
  | 'separation-price'
  | 'shop-price'
  | 'price'
  | 'minimum'
  | 'timeline'
  | 'techniques'
  | 'recommend'
  | 'design'
  | 'files'
  | 'order'
  | 'contact'
  | 'location'
  | 'fallback';

export interface AssistantReply {
  intent: AssistantIntent;
  text: string;
}

/** Lowercase, unify Arabic letterforms/digits, and squeeze whitespace. */
function normalizeQuestion(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAny(norm: string, words: readonly string[]): boolean {
  return words.some((word) => norm.includes(word));
}

const PRICE_WORDS = ['سعر', 'اسعار', 'بكام', 'بكم', 'price', 'cost', 'pricing'] as const;
const SEPARATION_WORDS = ['فصل الالوان', 'فصل لون', 'سبوت', 'separation', 'spot color'] as const;
const SHOP_WORDS = [
  'المتجر',
  'تصاميم جاهزه',
  'جاهزه للبيع',
  'white-label',
  'white label',
  'halftone',
  'pattern pack',
  'shop',
  'ready-made designs',
] as const;
const TECHNIQUE_WORDS = [
  'تقنيه',
  'تقنيات',
  'انواع الطباعه',
  'technique',
  'techniques',
  'print methods',
] as const;

const GARMENT_WORDS: readonly (readonly [GarmentId, readonly string[]])[] = [
  ['tshirt', ['تيشيرت', 'تي شيرت', 'tshirt', 't-shirt', 't shirt']],
  ['hoodie', ['هودي', 'هوديز', 'سويت شيرت', 'hoodie', 'hoodies']],
  ['workwear', ['يونيفورم', 'ملابس عمل', 'workwear', 'uniform']],
  ['team', ['فريق', 'فرق', 'فعاليه', 'فعاليات', 'team', 'event']],
];

function detectGarment(norm: string): GarmentId | null {
  for (const [id, words] of GARMENT_WORDS) {
    if (hasAny(norm, words)) return id;
  }
  return null;
}

function techniqueLines(dict: Dict, ids: readonly TechniqueId[]): string {
  return ids
    .map((id) => `• ${t(dict, `technique.${id}`)} — ${t(dict, `technique.${id}.why`)}`)
    .join('\n');
}

function separationPriceText(dict: Dict, lang: Lang, data?: AssistantCatalogData): string {
  const intro = t(dict, 'assistant.separationIntro');
  if (!data) return `${intro}\n${t(dict, 'assistant.digitalPages')}`;
  const lines = data.separationPrices.map(
    (item) => `• ${item.title[lang]} — ${item.price[lang]} (${item.note[lang]})`,
  );
  return [intro, ...lines].join('\n');
}

function shopPriceText(dict: Dict, lang: Lang, data?: AssistantCatalogData): string {
  const intro = t(dict, 'assistant.shopIntro');
  if (!data) return `${intro}\n${t(dict, 'assistant.digitalPages')}`;
  const lines = data.shopCatalog.map(
    (product) =>
      `• ${product.title[lang]} — $${product.price}` +
      (product.priceNote ? ` (${product.priceNote[lang]})` : ''),
  );
  return [intro, ...lines].join('\n');
}

/** Answer one visitor question. Pure: same input → same reply. */
export function answerAssistantQuestion(
  question: string,
  lang: Lang,
  dict: Dict,
  data?: AssistantCatalogData,
): AssistantReply {
  const norm = normalizeQuestion(question);
  const reply = (intent: AssistantIntent, text: string): AssistantReply => ({ intent, text });

  if (norm === '') return reply('fallback', t(dict, 'assistant.fallback'));

  const wordCount = norm.split(' ').filter(Boolean).length;
  // Latin greetings match on word boundaries ("hi" must not fire inside
  // "Which"); Arabic greetings match as substrings within short questions.
  const latinGreeting = /(^|\s)(hello|hi|hey)(\s|$|[!.?,])/u.test(norm);
  if (
    wordCount <= 5 &&
    (latinGreeting || hasAny(norm, ['مرحبا', 'اهلا', 'سلام', 'صباح', 'مساء الخير']))
  ) {
    return reply('greeting', t(dict, 'assistant.greeting'));
  }
  if (hasAny(norm, ['شكرا', 'thanks', 'thank you'])) {
    return reply('thanks', t(dict, 'assistant.thanks'));
  }

  if (hasAny(norm, SEPARATION_WORDS)) {
    return reply('separation-price', separationPriceText(dict, lang, data));
  }
  if (hasAny(norm, SHOP_WORDS)) {
    return reply('shop-price', shopPriceText(dict, lang, data));
  }

  if (hasAny(norm, PRICE_WORDS)) {
    return reply('price', t(dict, 'assistant.priceGarment'));
  }

  // Recommendation: a quantity plus a garment or technique mention.
  const quantityMatch = norm.match(/\d[\d,]*/);
  const garment = detectGarment(norm);
  if (
    quantityMatch &&
    (garment !== null || hasAny(norm, [...TECHNIQUE_WORDS, 'اطبع', 'طباعه', 'print']))
  ) {
    const numbers = parseQuantityNumbers(quantityMatch[0]);
    if (numbers && numbers.length > 0) {
      const result = recommendTechniques({
        garment: garment ?? 'other',
        quantity: quantityMatch[0],
        designStatus: 'discuss',
      });
      const text = [
        t(dict, 'assistant.recommendIntro'),
        techniqueLines(dict, result.techniques),
        t(dict, 'advisor.disclaimer'),
      ]
        .filter(Boolean)
        .join('\n');
      return reply('recommend', text);
    }
  }

  if (hasAny(norm, ['حد ادني', 'اقل كميه', 'minimum', 'min quantity', 'small quantit'])) {
    return reply('minimum', t(dict, 'assistant.minimum'));
  }
  if (
    hasAny(norm, ['مده التنفيذ', 'كم يوم', 'مده', 'تنفيذ', 'how long', 'timeline', 'lead time'])
  ) {
    return reply('timeline', t(dict, 'assistant.timeline'));
  }
  if (hasAny(norm, TECHNIQUE_WORDS)) {
    const text = `${t(dict, 'assistant.techniquesIntro')}\n${techniqueLines(dict, TECHNIQUE_IDS)}`;
    return reply('techniques', text);
  }
  if (
    hasAny(norm, [
      'ملف',
      'ارفق',
      'ابعت الملف',
      'attach',
      'upload',
      'send my design',
      'send the file',
    ])
  ) {
    return reply('files', t(dict, 'assistant.files'));
  }
  if (hasAny(norm, ['تصميم', 'رسمه', 'لوجو', 'design', 'logo', 'artwork', 'illustration'])) {
    return reply('design', t(dict, 'assistant.design'));
  }
  if (hasAny(norm, ['اطلب', 'اوردر', 'احجز', 'order', 'book'])) {
    return reply('order', t(dict, 'assistant.order'));
  }
  if (
    hasAny(norm, [
      'واتساب',
      'رقم',
      'هاتف',
      'تواصل',
      'ايميل',
      'بريد',
      'whatsapp',
      'phone',
      'email',
      'contact',
    ])
  ) {
    return reply(
      'contact',
      t(dict, 'assistant.contactIntro', {
        whatsapp: siteConfig.whatsappDisplay,
        email: siteConfig.email,
      }),
    );
  }
  if (hasAny(norm, ['فين', 'مكانكم', 'عنوان', 'القاهره', 'where', 'located', 'address', 'cairo'])) {
    return reply('location', t(dict, 'assistant.location'));
  }

  return reply('fallback', t(dict, 'assistant.fallback'));
}
