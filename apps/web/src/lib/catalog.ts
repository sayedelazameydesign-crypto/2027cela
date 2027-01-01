/**
 * Single source of truth for the sellable digital items, the published fixed
 * USD prices, and the service-page FAQs.
 *
 * The visible shop / color-separation / service pages and the JSON-LD
 * structured data are both checked against this module (see
 * tests/web/catalog.test.ts), so a price or a question can never drift
 * between what a visitor reads and what search engines and AI models read.
 *
 * Nothing here is invented: garment-printing prices, minimum quantities, and
 * production timelines are never published (they are confirmed per order in
 * writing). Only the fixed-price digital items appear, exactly as shown on
 * the pages.
 */

export type Lang = 'en' | 'ar';

export interface Bilingual {
  en: string;
  ar: string;
}

/** A digital product sold at a fixed USD price. */
export interface ShopProduct {
  /** Stable id, used to build the schema @id and the test lookups. */
  id: string;
  /** Category label shown above the title. */
  tag: Bilingual;
  /** Visible product title. */
  title: Bilingual;
  /** Fixed price in USD. */
  price: number;
  /** Extra price note (e.g. a launch price) shown under the price. */
  priceNote?: Bilingual;
  /** Visible description paragraph. */
  description: Bilingual;
  /**
   * English short label used in the pre-filled WhatsApp order message, so
   * both languages ask for the same item in the same words.
   */
  orderLabel: string;
  /** Visible order button label. */
  cta: Bilingual;
}

/** A published fixed price for a color-separation service. */
export interface SeparationPrice {
  id: string;
  title: Bilingual;
  /** Price as printed (e.g. "$15", "$20–$25", "+30%"). */
  price: Bilingual;
  /** Numeric bounds for schema.org offers (absent for the rush surcharge). */
  amount?: { min: number; max: number };
  /** Short qualifier line under the price. */
  note: Bilingual;
  /** Visible bullet list. */
  bullets: { en: string[]; ar: string[] };
  /** Whether the card is the highlighted one. */
  featured?: boolean;
}

/** A visible question/answer pair, rendered as <details> and as FAQPage. */
export interface FaqEntry {
  question: Bilingual;
  answer: Bilingual;
}

/** Metadata for a service page's Service schema. */
export interface ServiceMeta {
  id: string;
  name: Bilingual;
  serviceType: Bilingual;
  description: Bilingual;
  areaServed: Bilingual;
}

export const shopCatalog: ShopProduct[] = [
  {
    id: 'great-outdoors-mountain-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'The Great Outdoors — Vintage Mountain Badge',
      ar: 'The Great Outdoors — شارة جبال فينتاج',
    },
    price: 15,
    description: {
      en: 'Vintage national-park badge, pre-separated and press-ready: 3 spot colors with a white underbase and black keyline. Pantone 165 C & 3125 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة بأسلوب المنتزهات الوطنية، مفصولة وجاهزة للمكبس: 3 ألوان سبوت مع Underbase أبيض وخط أسود. Pantone 165 C و3125 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    orderLabel: 'The Great Outdoors badge',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'dog-dad-pet-lover-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: { en: 'Dog Dad — Retro Pet Lover Badge', ar: 'Dog Dad — شارة عشاق الكلاب' },
    price: 15,
    description: {
      en: 'Warm retro paw-print badge separated for dark garments: 3 spot colors with a dark-garment underbase. Pantone 130 C & 3125 C · full commercial license.',
      ar: 'شارة ريترو دافئة لمحبي الكلاب، مفصولة للقمصان الغامقة: 3 ألوان سبوت مع Underbase جاهز. Pantone 130 C و3125 C · ترخيص تجاري كامل.',
    },
    orderLabel: 'the Dog Dad badge',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'but-first-coffee-cafe-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'But First, Coffee — Retro Cafe Badge',
      ar: 'But First, Coffee — شارة المقاهي الكلاسيكية',
    },
    price: 15,
    description: {
      en: 'Vintage diner-style coffee badge pre-separated in 3 spot colors, tuned for cream or heather garments. Pantone 4625 C & 130 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة مقهى بأسلوب الدينر الكلاسيكي، مفصولة بـ 3 ألوان سبوت ومضبوطة للقمصان الكريمي والهيذر. Pantone 4625 C و130 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    orderLabel: 'the But First, Coffee badge',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'teachers-plant-seeds-apple-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'Teachers Plant Seeds — Retro Apple Badge',
      ar: 'Teachers Plant Seeds — شارة المعلمين',
    },
    price: 15,
    description: {
      en: 'Gift-badge style for teachers, pre-separated in 3 spot colors for charcoal garments with an underbase. Pantone 485 C & 356 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة لفئة هدايا المعلمين، مفصولة بـ 3 ألوان سبوت للقمصان الفحمية مع Underbase. Pantone 485 C و356 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    orderLabel: 'the Teachers Plant Seeds badge',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'summer-of-football-2026-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'Summer of Football 2026 — Retro Soccer Badge',
      ar: 'Summer of Football 2026 — شارة كرة القدم',
    },
    price: 19,
    description: {
      en: 'Trademark-safe supporter badge for the 2026 summer season: 3 spot colors with a white underbase. Pantone 356 C & 130 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة جماهيرية آمنة من العلامات التجارية لموسم صيف 2026: 3 ألوان سبوت مع Underbase أبيض. Pantone 356 C و130 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    orderLabel: 'the Summer of Football 2026 badge',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'next-2-kids-model',
    tag: { en: 'Complete kids model', ar: 'نموذج أطفال كامل' },
    title: {
      en: 'NEXT 2 — Kids Sizes 2–5 Years',
      ar: 'NEXT 2 — تيشيرتات الأطفال (2–5 سنوات)',
    },
    price: 15,
    description: {
      en: 'The NEXT 2 kids artwork with 5 separated films per size (20 pages in total) and complete mockups for sizes 2, 3, 4, and 5, with underbase and print-size 1:1 PDF files.',
      ar: 'رسمة NEXT 2 الأطفال مع 5 أفلام مفصولة لكل مقاس (20 صفحة إجمالًا)، ونماذج كاملة لمقاسات 2 و3 و4 و5 سنوات، مع Underbase وملفات PDF بمقياس 1:1 جاهزة للطباعة.',
    },
    orderLabel: 'the NEXT 2 kids model',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'ospiumo-snkimo-kids-model',
    tag: { en: 'Complete kids model', ar: 'نموذج أطفال كامل' },
    title: {
      en: 'OSPIUMO / SNKIMO — Kids Front & Back Complete Model',
      ar: 'OSPIUMO / SNKIMO — نموذج أطفال أمامي وخلفي',
    },
    price: 19,
    description: {
      en: 'A full kids shirt model: OSPIUMO front and SNKIMO back design, six mockups in different fabric colors, and editable SVG/PDF files with transparent 300 DPI PNGs. The child photo is not included.',
      ar: 'نموذج قميص أطفال كامل: تصميم أمامي OSPIUMO وخلفي SNKIMO، ستة موديلات بألوان قماش مختلفة، وملفات SVG/PDF قابلة للتعديل وPNG شفاف بدقة 300 DPI. صورة الطفل غير مضمّنة.',
    },
    orderLabel: 'the OSPIUMO / SNKIMO kids model',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'halftone-pattern-pack-vol-1',
    tag: { en: 'Pattern pack', ar: 'حزمة أنماط' },
    title: {
      en: 'Halftone Pattern Pack Vol.1 — 20 Patterns',
      ar: 'حزمة أنماط الهالفتون Vol.1 — 20 نمطًا',
    },
    price: 9,
    priceNote: {
      en: 'Launch price — regular price $19',
      ar: 'سعر الإطلاق — السعر العادي $19',
    },
    description: {
      en: '20 seamless PNG halftone patterns (2000 × 2000 px, 300 DPI, transparent background) built on a classic 45° dot grid in black and white, with a usage guide and a commercial license — the full ZIP is delivered after purchase.',
      ar: '20 نمط هالفتون PNG متصل الحواف (2000 × 2000 بكسل، 300 DPI، خلفية شفافة) مبنية على شبكة نقاط كلاسيكية بزاوية 45°، بنقط أسود وأبيض، مع دليل استخدام وترخيص تجاري — ويُسلّم ملف ZIP الكامل بعد الشراء.',
    },
    orderLabel: 'the halftone pattern pack',
    cta: { en: 'Order via WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'white-label-bundle-10-designs',
    tag: { en: 'Design bundle', ar: 'حزمة تصاميم' },
    title: { en: 'White-label bundle — 10 designs', ar: 'حزمة White-Label — 10 تصاميم' },
    price: 39,
    description: {
      en: 'Need ready-made designs separated for your clients? Our pre-separated catalog can be white-labeled with your shop, school, or brand name: a bundle of 10 designs for $39, with no monthly subscription.',
      ar: 'تحتاج تصاميم جاهزة مفصولة لعملائك؟ كتالوجنا المفصول مسبقًا يمكن تخصيصه باسم محلك أو مدرستك أو علامتك التجارية (White-Label): حزمة 10 تصاميم بـ $39، بدون أي اشتراك شهري.',
    },
    orderLabel: 'the white-label bundle',
    cta: { en: 'Order the catalog on WhatsApp', ar: 'اطلب الكتالوج عبر واتساب' },
  },
];

/** The published fixed prices of the color-separation service. */
export const separationPrices: SeparationPrice[] = [
  {
    id: 'spot-color-separation',
    title: { en: 'Spot color separation', ar: 'فصل ألوان سبوت' },
    price: { en: '$15', ar: '$15' },
    amount: { min: 15, max: 15 },
    note: { en: '1–4 colors · 12–24 hours', ar: '1–4 ألوان · 12–24 ساعة' },
    bullets: {
      en: [
        'Layered AI/EPS with Pantone spots',
        '300 DPI PSD with true spot channels',
        'White underbase, built and knocked out',
        'Per-screen PDF proof',
      ],
      ar: [
        'ملفات AI/EPS بطبقات Pantone',
        'PSD بدقة 300 DPI بقنوات سبوت حقيقية',
        'Underbase أبيض مبني ومفرّغ',
        'معاينة PDF لكل شاشة',
      ],
    },
    featured: true,
  },
  {
    id: 'simulated-process',
    title: { en: 'Simulated process', ar: 'بروسيس كامل' },
    price: { en: '$20–$25', ar: '$20–$25' },
    amount: { min: 20, max: 25 },
    note: { en: 'CMYK + underbase · 12–24 hours', ar: 'CMYK + Underbase · 12–24 ساعة' },
    bullets: {
      en: [
        'Full-color separations for photos and gradients',
        'Tuned halftones for dark garments',
        'RIP-ready alpha channels',
      ],
      ar: [
        'فصل كامل الألوان للصور والتدرجات',
        'هالفتون مضبوط للقمصان الغامقة',
        'قنوات ألفا جاهزة للـ RIP',
      ],
    },
  },
  {
    id: 'dtf-press-ready-prep',
    title: { en: 'DTF press-ready prep', ar: 'تجهيز ملفات DTF' },
    price: { en: '$15', ar: '$15' },
    amount: { min: 15, max: 15 },
    note: {
      en: 'Cleaned artwork · transparent background',
      ar: 'رسمة نظيفة · خلفية شفافة',
    },
    bullets: {
      en: ['Cleaned artwork and color-profile preparation', 'Ready for instant DTF film output'],
      ar: ['تنظيف الرسمة وضبط ملف الألوان', 'جاهز لإنتاج فيلم الـ DTF فورًا'],
    },
  },
  {
    id: 'rush-delivery',
    title: { en: 'Rush delivery', ar: 'تسليم مستعجل' },
    price: { en: '+30%', ar: '+30%' },
    note: { en: 'Under 12 hours', ar: 'أقل من 12 ساعة' },
    bullets: {
      en: [
        'Standard overnight delivery is 12–24 hours',
        'Custom bulk rates for factories and bulk orders in Egypt',
      ],
      ar: ['التسليم الليلي العادي خلال 12–24 ساعة', 'باقات جملة خاصة للمصانع والكميات الكبيرة'],
    },
  },
];

/** FAQs published on the service pages (rendered as <details> and as FAQPage). */
export const serviceFaqs: Record<string, FaqEntry[]> = {
  'custom-t-shirt-printing': [
    {
      question: {
        en: 'Do you accept small quantities?',
        ar: 'هل تقبلون كميات قليلة؟',
      },
      answer: {
        en: 'The minimum quantity depends on the garment and technique, so there is no single number for every order. Send us the approximate quantity and we will tell you honestly whether it fits and how the price is calculated.',
        ar: 'الحد الأدنى للكمية يختلف حسب القطعة وتقنية الطباعة، فلا يوجد رقم واحد لكل الطلبات. أرسل لنا الكمية التقريبية وسنخبرك بصدق هل تناسب الطلب وكيف يُحسب سعره.',
      },
    },
    {
      question: { en: 'Can you help with the design?', ar: 'هل تساعدون في التصميم؟' },
      answer: {
        en: 'Yes. Garment graphic design is one of our services — we work with you on the artwork before printing, then print it in the same place.',
        ar: 'نعم. التصميم الجرافيك للملابس إحدى خدماتنا، فنعمل معك على الرسمة قبل الطباعة — ونطبعها بعد ذلك في المكان نفسه.',
      },
    },
    {
      question: { en: 'How is the price calculated?', ar: 'كيف يُحسب السعر؟' },
      answer: {
        en: 'It depends on the garment type, print technique, number of colors, print positions, and quantity. We confirm the final price with you in writing before production starts.',
        ar: 'يتوقف على نوع القطعة وتقنية الطباعة وعدد الألوان ومواضع الطباعة والكمية. ونؤكّد لك السعر النهائي كتابةً قبل بدء الإنتاج.',
      },
    },
  ],
  'screen-printing': [
    {
      question: { en: 'How is the price calculated?', ar: 'كيف يُحسب السعر؟' },
      answer: {
        en: 'It depends on the garment type, print technique, number of colors, print positions, and quantity. We confirm the final price with you in writing before production starts.',
        ar: 'يتوقف على نوع القطعة وتقنية الطباعة وعدد الألوان ومواضع الطباعة والكمية. ونؤكّد لك السعر النهائي كتابةً قبل بدء الإنتاج.',
      },
    },
    {
      question: { en: 'How long does production take?', ar: 'ما مدة التنفيذ؟' },
      answer: {
        en: 'The timeline depends on the quantity and technique, and we confirm it with you in writing together with the price.',
        ar: 'المدة تتوقف على الكمية والتقنية، ونؤكدها معك كتابةً مع السعر.',
      },
    },
    {
      question: { en: 'Do you accept small quantities?', ar: 'هل تقبلون كميات قليلة؟' },
      answer: {
        en: 'The minimum quantity depends on the garment and technique, so there is no single number for every order. Send us the approximate quantity and we will tell you honestly whether it fits and how the price is calculated.',
        ar: 'الحد الأدنى للكمية يختلف حسب القطعة وتقنية الطباعة، فلا يوجد رقم واحد لكل الطلبات. أرسل لنا الكمية التقريبية وسنخبرك بصدق هل تناسب الطلب وكيف يُحسب سعره.',
      },
    },
  ],
};

/** Service metadata for the Service schema of each service page. */
export const serviceMeta: Record<string, ServiceMeta> = {
  'custom-t-shirt-printing': {
    id: 'custom-t-shirt-printing',
    name: {
      en: 'Custom t-shirt printing and custom apparel in Cairo',
      ar: 'طباعة تيشيرتات مخصصة وملابس مخصصة في القاهرة',
    },
    serviceType: {
      en: 'Custom garment printing and graphic design — t-shirts, hoodies, workwear, and team or event clothing',
      ar: 'طباعة ملابس وتصميم جرافيك مخصص — تيشيرتات وهوديز وملابس عمل وملابس فرق وفعاليات',
    },
    description: {
      en: 'T-shirts designed and printed in one place in Cairo, Egypt — from the first artwork idea to the finished garment, with the price and timeline confirmed in writing before production.',
      ar: 'تيشيرتات تُصمَّم وتُطبَع في مكان واحد في القاهرة، مصر — من فكرة الرسمة الأولى إلى القطعة الجاهزة، مع تأكيد السعر والمدة كتابةً قبل الإنتاج.',
    },
    areaServed: { en: 'Cairo, Egypt', ar: 'القاهرة، مصر' },
  },
  'screen-printing': {
    id: 'screen-printing',
    name: { en: 'Screen printing in Cairo', ar: 'سلك سكرين في القاهرة' },
    serviceType: {
      en: 'Screen printing for garments — durable, cost-effective runs of one design on t-shirts, hoodies, workwear, and team clothing',
      ar: 'طباعة السلك سكرين على الملابس — Runs متينة وموفّرة لنفس التصميم على التيشيرتات والهوديز وملابس العمل وملابس الفرق',
    },
    description: {
      en: 'Screen printing is the classic garment-printing technique — durable with great value per piece at volume, on t-shirts, hoodies, workwear, and team or event clothing in Cairo, Egypt.',
      ar: 'طباعة السلك سكرين هي التقنية الكلاسيكية لطباعة الملابس — متينة وقيمتها ممتازة لكل قطعة مع الكمية، على التيشيرتات والهوديز وملابس العمل وملابس الفرق والفعاليات في القاهرة، مصر.',
    },
    areaServed: { en: 'Cairo, Egypt', ar: 'القاهرة، مصر' },
  },
  'color-separation': {
    id: 'color-separation',
    name: { en: 'Color separation for screen printing', ar: 'فصل ألوان للطباعة الشاشية' },
    serviceType: {
      en: 'Press-ready spot-color and simulated-process color separation, DTF file preparation, and vector redraw',
      ar: 'فصل ألوان سبوت وبروسيس كامل جاهز للمكبس، وتجهيز ملفات DTF، وإعادة رسم فيكتور',
    },
    description: {
      en: 'Press-ready color separation files for print shops worldwide — open AI / EPS / PSD source files with named Pantone spot layers, a built white underbase, tuned halftones, and a per-screen PDF proof, delivered within 12–24 hours.',
      ar: 'ملفات فصل ألوان جاهزة للمكبس لمطابع العالم — ملفات مصدرية مفتوحة بصيغ AI / EPS / PSD بطبقات سبوت مسماة بأكواد Pantone، وUnderbase أبيض مبني بدقة، وهالفتون مضبوط، ومعاينة PDF لكل شاشة، وتسليم خلال 12–24 ساعة.',
    },
    areaServed: { en: 'Worldwide', ar: 'عالميًا' },
  },
};

/** The pre-filled WhatsApp order message for a product. */
export function orderMessage(product: ShopProduct): string {
  return `Hello, I would like to order ${product.orderLabel} ($${product.price}). Please send the payment details.`;
}

/** The pre-filled WhatsApp message for the free first separation. */
export const freeSeparationMessage =
  'Hello, I would like to claim the first color separation free. I will send my artwork, garment color and ink type.';

/**
 * Build-time tokens for the pre-filled WhatsApp links.
 *
 * The shop and color-separation pages reference `__ORDER_MSG_<ID>__` instead
 * of hand-written, URL-encoded messages, so the message a customer sends —
 * including the price inside it — is always the one in this catalog.
 */
export function orderTokens(): Record<string, string> {
  const tokens: Record<string, string> = {
    __ORDER_MSG_FREE_SEPARATION__: encodeURIComponent(freeSeparationMessage),
  };
  for (const product of shopCatalog) {
    const key = product.id.toUpperCase().replace(/-/g, '_');
    tokens[`__ORDER_MSG_${key}__`] = encodeURIComponent(orderMessage(product));
  }
  return tokens;
}
