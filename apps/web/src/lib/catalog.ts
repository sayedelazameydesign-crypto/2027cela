/**
 * Single source of truth for the sellable digital items, the published fixed
 * USD prices, and the service-page FAQs.
 *
 * The visible shop / color-separation / service pages, the generated
 * structured data, the /llms.txt summary, and the pre-filled WhatsApp order
 * messages are all produced from this module (see ./render.ts, ./schema.ts,
 * ./llms.ts, and tests/web/catalog.test.ts), so a price, a file format, or a
 * question can never drift between what a visitor reads and what search
 * engines and AI models read.
 *
 * Nothing here is invented: garment-printing prices, minimum quantities, and
 * production timelines are never published (they are confirmed per order in
 * writing). Only the fixed-price digital items appear, exactly as shown on
 * the pages.
 *
 * Every sellable item carries three layers of sales copy:
 * - `outcome`     — the result the buyer gets (the reason to buy), not a
 *                   feature list.
 * - `description` — the technically precise proof behind that outcome.
 * - `deliverables`— the friction reducer: exactly what lands in the buyer's
 *                   inbox after payment (file formats, screen count,
 *                   resolution, license).
 */

export type Lang = 'en' | 'ar';

export interface Bilingual {
  en: string;
  ar: string;
}

/** One "what you receive" row: a short label and its value. */
export interface Deliverable {
  /** Short label, e.g. "File formats". */
  label: Bilingual;
  /** The value, e.g. "AI · EPS · SVG". */
  value: Bilingual;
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
  /** Outcome-led line: the result the buyer gets, not the feature list. */
  outcome: Bilingual;
  /** Visible description paragraph. */
  description: Bilingual;
  /** Exactly what arrives after payment — the friction reducer. */
  deliverables: Deliverable[];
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
  /** Exactly what the buyer receives for this price. */
  deliverables: Deliverable[];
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
    outcome: {
      en: 'Print it right the first time — the artwork arrives already separated, so there is nothing to redraw.',
      ar: 'اطبعه صحيحًا من أول مرة — الرسم يصل مفصولًا مسبقًا، فلا شيء لإعادة فصله.',
    },
    description: {
      en: 'Vintage national-park badge, pre-separated and press-ready: 3 spot colors with a white underbase and black keyline. Pantone 165 C & 3125 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة بأسلوب المنتزهات الوطنية، مفصولة وجاهزة للمكبس: 3 ألوان سبوت مع Underbase أبيض وخط أسود. Pantone 165 C و3125 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS · SVG', ar: 'AI · EPS · SVG' },
      },
      {
        label: { en: 'Spot colors', ar: 'ألوان سبوت' },
        value: { en: '3 · Pantone 165 C + 3125 C', ar: '3 · Pantone 165 C + 3125 C' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: {
          en: 'White, built and knocked out + black keyline',
          ar: 'أبيض، مبني ومفرّغ مع خط أسود',
        },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'The Great Outdoors badge',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'dog-dad-pet-lover-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: { en: 'Dog Dad — Retro Pet Lover Badge', ar: 'Dog Dad — شارة عشاق الكلاب' },
    price: 15,
    outcome: {
      en: 'A warm retro badge that stays readable on dark garments — the underbase is already built in.',
      ar: 'شارة ريترو دافئة تبقى واضحة على القمصان الغامقة — والـ Underbase مبني مسبقًا.',
    },
    description: {
      en: 'Warm retro paw-print badge separated for dark garments: 3 spot colors with a dark-garment underbase. Pantone 130 C & 3125 C · full commercial license.',
      ar: 'شارة ريترو دافئة لمحبي الكلاب، مفصولة للقمصان الغامقة: 3 ألوان سبوت مع Underbase جاهز. Pantone 130 C و3125 C · ترخيص تجاري كامل.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS · SVG', ar: 'AI · EPS · SVG' },
      },
      {
        label: { en: 'Spot colors', ar: 'ألوان سبوت' },
        value: { en: '3 · Pantone 130 C + 3125 C', ar: '3 · Pantone 130 C + 3125 C' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: {
          en: 'Built for dark garments, knocked out',
          ar: 'جاهز للقمصان الغامقة، ومفرّغ',
        },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — full use', ar: 'تجاري — استخدام كامل' },
      },
    ],
    orderLabel: 'the Dog Dad badge',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'but-first-coffee-cafe-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'But First, Coffee — Retro Cafe Badge',
      ar: 'But First, Coffee — شارة المقاهي الكلاسيكية',
    },
    price: 15,
    outcome: {
      en: 'Cafe nostalgia in one download — separated and tuned for cream and heather tees.',
      ar: 'حنين المقاهي في ملف واحد — مفصول ومضبوط للتيشيرتات الكريمي والهيذر.',
    },
    description: {
      en: 'Vintage diner-style coffee badge pre-separated in 3 spot colors, tuned for cream or heather garments. Pantone 4625 C & 130 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة مقهى بأسلوب الدينر الكلاسيكي، مفصولة بـ 3 ألوان سبوت ومضبوطة للقمصان الكريمي والهيذر. Pantone 4625 C و130 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS · SVG', ar: 'AI · EPS · SVG' },
      },
      {
        label: { en: 'Spot colors', ar: 'ألوان سبوت' },
        value: { en: '3 · Pantone 4625 C + 130 C', ar: '3 · Pantone 4625 C + 130 C' },
      },
      {
        label: { en: 'Tuned for', ar: 'مضبوطة لـ' },
        value: { en: 'Cream and heather garments', ar: 'القمصان الكريمي والهيذر' },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the But First, Coffee badge',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'teachers-plant-seeds-apple-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'Teachers Plant Seeds — Retro Apple Badge',
      ar: 'Teachers Plant Seeds — شارة المعلمين',
    },
    price: 15,
    outcome: {
      en: 'A gift badge for teachers that prints cleanly on charcoal — already separated and press-ready.',
      ar: 'شارة هدايا للمعلمين تُطبع نظيفة على القماش الفحمي — مفصولة مسبقًا وجاهزة للمكبس.',
    },
    description: {
      en: 'Gift-badge style for teachers, pre-separated in 3 spot colors for charcoal garments with an underbase. Pantone 485 C & 356 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة لفئة هدايا المعلمين، مفصولة بـ 3 ألوان سبوت للقمصان الفحمية مع Underbase. Pantone 485 C و356 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS · SVG', ar: 'AI · EPS · SVG' },
      },
      {
        label: { en: 'Spot colors', ar: 'ألوان سبوت' },
        value: { en: '3 · Pantone 485 C + 356 C', ar: '3 · Pantone 485 C + 356 C' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: {
          en: 'White, built for charcoal garments',
          ar: 'أبيض، مبني للقمصان الفحمية',
        },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the Teachers Plant Seeds badge',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'summer-of-football-2026-badge',
    tag: { en: 'Pre-separated badge', ar: 'شارة مفصولة' },
    title: {
      en: 'Summer of Football 2026 — Retro Soccer Badge',
      ar: 'Summer of Football 2026 — شارة كرة القدم',
    },
    price: 19,
    outcome: {
      en: 'Trademark-safe supporter art for the 2026 season — already separated and press-ready.',
      ar: 'فن جماهيني آمن من العلامات التجارية لموسم 2026 — مفصول مسبقًا وجاهز للمكبس.',
    },
    description: {
      en: 'Trademark-safe supporter badge for the 2026 summer season: 3 spot colors with a white underbase. Pantone 356 C & 130 C · AI / EPS / SVG files after purchase.',
      ar: 'شارة جماهيرية آمنة من العلامات التجارية لموسم صيف 2026: 3 ألوان سبوت مع Underbase أبيض. Pantone 356 C و130 C · ملفات AI / EPS / SVG بعد الشراء.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS · SVG', ar: 'AI · EPS · SVG' },
      },
      {
        label: { en: 'Spot colors', ar: 'ألوان سبوت' },
        value: { en: '3 · Pantone 356 C + 130 C', ar: '3 · Pantone 356 C + 130 C' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: { en: 'White, built and knocked out', ar: 'أبيض، مبني ومفرّغ' },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the Summer of Football 2026 badge',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'next-2-kids-model',
    tag: { en: 'Complete kids model', ar: 'نموذج أطفال كامل' },
    title: {
      en: 'NEXT 2 — Kids Sizes 2–5 Years',
      ar: 'NEXT 2 — تيشيرتات الأطفال (2–5 سنوات)',
    },
    price: 15,
    outcome: {
      en: 'Every size from 2 to 5 covered in one download — films, mockups and print-size files included.',
      ar: 'كل المقاسات من 2 إلى 5 في ملف واحد — أفلام ونماذج وملفات بمقاس الطباعة.',
    },
    description: {
      en: 'The NEXT 2 kids artwork with 5 separated films per size (20 pages in total) and complete mockups for sizes 2, 3, 4, and 5, with underbase and print-size 1:1 PDF files.',
      ar: 'رسمة NEXT 2 الأطفال مع 5 أفلام مفصولة لكل مقاس (20 صفحة إجمالًا)، ونماذج كاملة لمقاسات 2 و3 و4 و5 سنوات، مع Underbase وملفات PDF بمقياس 1:1 جاهزة للطباعة.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: {
          en: 'Print-size 1:1 PDF · AI / EPS source',
          ar: 'PDF بمقاس 1:1 · ملف مصدر AI / EPS',
        },
      },
      {
        label: { en: 'Separated films', ar: 'الأفلام المفصولة' },
        value: { en: '5 per size · 20 pages in total', ar: '5 لكل مقاس · 20 صفحة إجمالًا' },
      },
      {
        label: { en: 'Sizes covered', ar: 'المقاسات المغطاة' },
        value: { en: '2 · 3 · 4 · 5 years', ar: '2 · 3 · 4 · 5 سنوات' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: { en: 'Included on every size', ar: 'مشمولة في كل مقاس' },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the NEXT 2 kids model',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'ospiumo-snkimo-kids-model',
    tag: { en: 'Complete kids model', ar: 'نموذج أطفال كامل' },
    title: {
      en: 'OSPIUMO / SNKIMO — Kids Front & Back Complete Model',
      ar: 'OSPIUMO / SNKIMO — نموذج أطفال أمامي وخلفي',
    },
    price: 19,
    outcome: {
      en: 'Front and back kids art with mockups on six fabric colors — show the client before you print it.',
      ar: 'رسم أطفال أمامي وخلفي مع نماذج بستة ألوان قماش — اعرضه على العميل قبل أن تطبعه.',
    },
    description: {
      en: 'A full kids shirt model: OSPIUMO front and SNKIMO back design, six mockups in different fabric colors, and editable SVG/PDF files with transparent 300 DPI PNGs. The child photo is not included.',
      ar: 'نموذج قميص أطفال كامل: تصميم أمامي OSPIUMO وخلفي SNKIMO، ستة موديلات بألوان قماش مختلفة، وملفات SVG/PDF قابلة للتعديل وPNG شفاف بدقة 300 DPI. صورة الطفل غير مضمّنة.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'SVG · PDF · transparent PNG', ar: 'SVG · PDF · PNG شفاف' },
      },
      {
        label: { en: 'Resolution', ar: 'الدقة' },
        value: { en: '300 DPI PNGs', ar: 'PNG بدقة 300 DPI' },
      },
      {
        label: { en: 'Mockups', ar: 'النماذج' },
        value: {
          en: 'Six fabric colors (child photo not included)',
          ar: 'ستة ألوان قماش (صورة الطفل غير مضمّنة)',
        },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the OSPIUMO / SNKIMO kids model',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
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
      en: 'Regular price $19, launch price $9 for a limited time',
      ar: 'السعر العادي $19، وسعر الإطلاق $9 لفترة محدودة',
    },
    outcome: {
      en: 'Stop rebuilding halftones by hand — 20 seamless patterns drop straight into your layout.',
      ar: 'توقّف عن بناء الهالفتون يدويًا — 20 نمطًا متصل الحواف يدخل تصميمك مباشرة.',
    },
    description: {
      en: '20 seamless PNG halftone patterns (2000 × 2000 px, 300 DPI, transparent background) built on a classic 45° dot grid in black and white, with a usage guide and a commercial license — the full ZIP is delivered after purchase.',
      ar: '20 نمط هالفتون PNG متصل الحواف (2000 × 2000 بكسل، 300 DPI، خلفية شفافة) مبنية على شبكة نقاط كلاسيكية بزاوية 45°، بنقط أسود وأبيض، مع دليل استخدام وترخيص تجاري — ويُسلّم ملف ZIP الكامل بعد الشراء.',
    },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: {
          en: '20 seamless PNGs + usage guide (ZIP)',
          ar: '20 ملف PNG متصل الحواف + دليل استخدام (ZIP)',
        },
      },
      {
        label: { en: 'Resolution', ar: 'الدقة' },
        value: { en: '2000 × 2000 px · 300 DPI', ar: '2000 × 2000 بكسل · 300 DPI' },
      },
      {
        label: { en: 'Background', ar: 'الخلفية' },
        value: { en: 'Transparent, 45° dot grid', ar: 'شفافة، شبكة نقاط 45°' },
      },
      {
        label: { en: 'License', ar: 'الترخيص' },
        value: { en: 'Commercial — no subscription', ar: 'تجاري — بلا اشتراك' },
      },
    ],
    orderLabel: 'the halftone pattern pack',
    cta: { en: 'Order on WhatsApp', ar: 'اطلب عبر واتساب' },
  },
  {
    id: 'white-label-bundle-10-designs',
    tag: { en: 'Design bundle', ar: 'حزمة تصاميم' },
    title: { en: 'White-label bundle — 10 designs', ar: 'حزمة White-Label — 10 تصاميم' },
    price: 39,
    outcome: {
      en: 'Sell ten designs under your own brand without designing them from scratch.',
      ar: 'بِع عشرة تصاميم باسم علامتك التجارية دون أن تصممها من الصفر.',
    },
    description: {
      en: 'Need ready-made designs separated for your clients? Our pre-separated catalog can be white-labeled with your shop, school, or brand name: a bundle of 10 designs for $39, with no monthly subscription.',
      ar: 'تحتاج تصاميم جاهزة مفصولة لعملائك؟ كتالوجنا المفصول مسبقًا يمكن تخصيصه باسم محلك أو مدرستك أو علامتك التجارية (White-Label): حزمة 10 تصاميم بـ $39، بدون أي اشتراك شهري.',
    },
    deliverables: [
      {
        label: { en: 'Designs included', ar: 'التصاميم المشمولة' },
        value: { en: '10 pre-separated designs', ar: '10 تصاميم مفصولة مسبقًا' },
      },
      {
        label: { en: 'Branding', ar: 'التخصيص بالعلامة' },
        value: {
          en: 'Your shop, school, or brand name',
          ar: 'اسم محلك أو مدرستك أو علامتك',
        },
      },
      {
        label: { en: 'Files', ar: 'الملفات' },
        value: {
          en: 'Press-ready production files',
          ar: 'ملفات إنتاج جاهزة للمكبس',
        },
      },
      {
        label: { en: 'Terms', ar: 'الشروط' },
        value: {
          en: 'One-off payment, no monthly fee',
          ar: 'دفعة واحدة، بلا رسوم شهرية',
        },
      },
    ],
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
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · EPS (layered) + PSD', ar: 'AI · EPS (بطبقات) + PSD' },
      },
      {
        label: { en: 'Resolution', ar: 'الدقة' },
        value: { en: '300 DPI PSD', ar: 'PSD بدقة 300 DPI' },
      },
      {
        label: { en: 'Color channels', ar: 'قنوات الألوان' },
        value: {
          en: 'True Pantone spot channels, one per screen',
          ar: 'قنوات سبوت Pantone حقيقية، واحدة لكل شاشة',
        },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: { en: 'White, built and knocked out', ar: 'أبيض، مبني ومفرّغ' },
      },
      {
        label: { en: 'Proof', ar: 'المعاينة' },
        value: { en: 'Per-screen PDF proof', ar: 'معاينة PDF لكل شاشة' },
      },
    ],
    featured: true,
  },
  {
    id: 'simulated-process',
    title: { en: 'Simulated process', ar: 'بروسيس كامل' },
    price: { en: '$20–$25', ar: '$20–$25' },
    amount: { min: 20, max: 25 },
    note: { en: 'CMYK + underbase · 12–24 hours', ar: 'CMYK + Underbase · 12–24 ساعة' },
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'AI · PSD · PDF proof', ar: 'AI · PSD · PDF معاينة' },
      },
      {
        label: { en: 'Artwork', ar: 'الرسمة' },
        value: {
          en: 'Full-color separations for photos and gradients',
          ar: 'فصل كامل الألوان للصور والتدرجات',
        },
      },
      {
        label: { en: 'Halftone', ar: 'الهالفتون' },
        value: { en: 'Tuned for dark garments', ar: 'مضبوط للقمصان الغامقة' },
      },
      {
        label: { en: 'Channels', ar: 'القنوات' },
        value: { en: 'RIP-ready alpha channels', ar: 'قنوات ألفا جاهزة للـ RIP' },
      },
      {
        label: { en: 'Underbase', ar: 'الطبقة البيضاء' },
        value: { en: 'White, built and knocked out', ar: 'أبيض، مبني ومفرّغ' },
      },
    ],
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
    deliverables: [
      {
        label: { en: 'File formats', ar: 'صيغ الملفات' },
        value: { en: 'Print-ready PNG · layered PSD', ar: 'PNG جاهز للطباعة · PSD بطبقات' },
      },
      {
        label: { en: 'Artwork', ar: 'الرسمة' },
        value: {
          en: 'Cleaned and color-profile prepared',
          ar: 'منظّفة ومضبوطة لملف الألوان',
        },
      },
      {
        label: { en: 'Background', ar: 'الخلفية' },
        value: { en: 'Transparent', ar: 'شفافة' },
      },
      {
        label: { en: 'Output', ar: 'الإخراج' },
        value: {
          en: 'Ready for instant DTF film',
          ar: 'جاهز لفيلم DTF فورًا',
        },
      },
    ],
  },
  {
    id: 'rush-delivery',
    title: { en: 'Rush delivery', ar: 'تسليم مستعجل' },
    price: { en: '+30%', ar: '+30%' },
    note: { en: 'Under 12 hours', ar: 'أقل من 12 ساعة' },
    deliverables: [
      {
        label: { en: 'Delivery', ar: 'التسليم' },
        value: { en: 'Under 12 hours', ar: 'أقل من 12 ساعة' },
      },
      {
        label: { en: 'Standard', ar: 'القياسي' },
        value: { en: '12–24 hours overnight', ar: '12–24 ساعة ليليًا' },
      },
      {
        label: { en: 'Volume', ar: 'الكميات' },
        value: {
          en: 'Custom bulk rates for factories and bulk orders in Egypt',
          ar: 'باقات جملة خاصة للمصانع والكميات الكبيرة',
        },
      },
    ],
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
  'graphic-design': [
    {
      question: {
        en: 'Can you design the artwork if I only have an idea?',
        ar: 'هل يمكنكم تصميم الرسمة إذا كانت مجرد فكرة؟',
      },
      answer: {
        en: 'Yes. Send the idea in whatever form you have — a sketch, references, photos, or a written description. We develop it into garment artwork, show you the result, and confirm the price and the timeline in writing before printing.',
        ar: 'نعم. أرسل الفكرة بأي شكل متاح — رسمة يدوية أو مراجع أو صور أو وصف مكتوب. نطوّرها إلى تصميم ملابس، ونعرض عليك النتيجة، ونؤكد السعر والمدة كتابةً قبل الطباعة.',
      },
    },
    {
      question: {
        en: 'Can you redraw a low-resolution logo or an existing image?',
        ar: 'هل يمكنكم إعادة رسم لوجو أو صورة بدقة منخفضة؟',
      },
      answer: {
        en: 'Often, yes. We redraw artwork as clean editable vector files, so the logo or the illustration prints crisply at the final size on the garment. We will tell you honestly if a file cannot be reproduced faithfully before you pay for anything.',
        ar: 'في الغالب نعم. نعيد رسمها كملف فيكتور نظيف قابل للتعديل، فيُطبع اللوجو أو الرسمة بوضوح بالمقاس النهائي على القطعة. وسنخبرك بصدق إن كان الملف لا يسمح بنتيجة أمينة قبل أن تدفع أي شيء.',
      },
    },
    {
      question: {
        en: 'What files do I get after the design is approved?',
        ar: 'ما الملفات التي أستلمها بعد اعتماد التصميم؟',
      },
      answer: {
        en: 'You receive the design at print size as AI, EPS, SVG, PDF, or PNG as agreed, with the colours called out for the chosen print technique — including Pantone spot references and a white underbase for dark garments when the design needs them.',
        ar: 'تستلم التصميم بمقاس الطباعة بصيغ AI أو EPS أو SVG أو PDF أو PNG حسب المتفق، مع تحديد الألوان للتقنية المختارة — بما يشمل مراجع Pantone وUnderbase أبيض للقطع الداكنة إن احتاج التصميم ذلك.',
      },
    },
    {
      question: {
        en: 'Who owns the artwork you design?',
        ar: 'لمن تعود ملكية التصميم الذي تصممونه؟',
      },
      answer: {
        en: 'The rights to each design are agreed with you in writing before the work starts, so both sides know exactly what you can reuse, print, and resell.',
        ar: 'تُحدَّد حقوق كل تصميم بالاتفاق الكتابي قبل بدء العمل، فيعرف الطرفان تمامًا ما يمكنك إعادة استخدامه وطباعته وبيعه.',
      },
    },
  ],
  'garment-design': [
    {
      question: {
        en: 'Can you design one garment or a whole small collection?',
        ar: 'هل تصممون قطعة واحدة أم مجموعة صغيرة كاملة؟',
      },
      answer: {
        en: 'Both. A single T-shirt design and a small collection with several pieces, colourways, and a size range are handled the same way, and the scope and the price are confirmed with you in writing before the work starts.',
        ar: 'الاثنان. تصميم تيشيرت واحد ومجموعة صغيرة من عدة قطع وألوان ومدى مقاسات يُداران بالطريقة نفسها، ويُؤكَّد نطاق العمل والسعر كتابةً قبل بدء التنفيذ.',
      },
    },
    {
      question: {
        en: "Do you design kids' clothing?",
        ar: 'هل تصممون ملابس أطفال؟',
      },
      answer: {
        en: "Yes. We design kids' T-shirts and two-piece sets: the artwork, the colourways, and where each print sits on the front and the back of the piece.",
        ar: 'نعم. نصمم تيشيرتات أطفال وأطقم من قطعتين: الرسمة والألوان وموضع كل طبعة على أمام القطعة وظهرها.',
      },
    },
    {
      question: {
        en: 'Can you print the designs you draw?',
        ar: 'هل تطبعون التصميمات التي ترسمونها؟',
      },
      answer: {
        en: 'Yes. Design and printing happen in the same place, so the artwork is prepared for the technique that will actually print it, and nothing is lost between the designer and the press.',
        ar: 'نعم. التصميم والطباعة في المكان نفسه، فتُجهَّز الرسمة للتقنية التي ستطبعها فعلًا، ولا يضيع شيء بين المصمم والمكبس.',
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
  'graphic-design': {
    id: 'graphic-design',
    name: {
      en: 'Garment graphic design in Cairo',
      ar: 'تصميم جرافيك للملابس في القاهرة',
    },
    serviceType: {
      en: 'Garment graphic design — logos, illustration, and typography drawn for clothing and prepared for the print technique',
      ar: 'تصميم جرافيك للملابس — لوجو ورسومات وتايبوغرافي تُرسم للقطعة وتُجهَّز لتقنية الطباعة',
    },
    description: {
      en: 'Garment graphic design in Cairo, Egypt: the artwork, the logo, or the illustration is designed for the garment it will be printed on, prepared for the technique that will print it, and approved by the customer before production.',
      ar: 'تصميم جرافيك للملابس في القاهرة، مصر: تُصمَّم الرسمة أو اللوجو أو العمل التوضيحي للقطعة التي ستُطبع عليها، وتُجهَّز للتقنية التي ستطبعها، ويعتمدها العميل قبل الإنتاج.',
    },
    areaServed: { en: 'Cairo, Egypt', ar: 'القاهرة، مصر' },
  },
  'garment-design': {
    id: 'garment-design',
    name: {
      en: 'Garment design and small-collection design',
      ar: 'تصميم ملابس وتصميم مجموعات صغيرة',
    },
    serviceType: {
      en: "Garment design — printed artwork, placement, colourways, and size range for T-shirts, hoodies, tank tops, and kids' sets",
      ar: 'تصميم ملابس — الرسمة المطبوعة وموضعها والألوان ومدى المقاسات لتيشيرتات وهوديز وتانك توب وأطقم أطفال',
    },
    description: {
      en: "Garment design in Cairo, Egypt: the printed artwork, where it sits on the piece, the colourways, and the size range for T-shirts, hoodies, tank tops, workwear, and kids' sets — designed in-house and printed in the same studio.",
      ar: 'تصميم ملابس في القاهرة، مصر: الرسمة المطبوعة وموضعها على القطعة والألوان ومدى المقاسات لتيشيرتات وهوديز وتانك توب وملابس عمل وأطقم أطفال — تصميم داخلي وطباعة في الاستوديو نفسه.',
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

/** The build-time token that carries a product's pre-filled order message. */
export function orderTokenFor(product: ShopProduct): string {
  return `__ORDER_MSG_${product.id.toUpperCase().replace(/-/g, '_')}__`;
}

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
    tokens[orderTokenFor(product)] = encodeURIComponent(orderMessage(product));
  }
  return tokens;
}
