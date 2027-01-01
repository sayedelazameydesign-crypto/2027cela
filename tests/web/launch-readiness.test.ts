import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractPdfLinks, extractPdfText } from '../../scripts/lib/pdf-text.mjs';
import { mailtoUrl, whatsappUrl } from '../../apps/web/src/lib/whatsapp';
import { validateLead } from '../../apps/web/src/lib/lead';
import { t } from '../../apps/web/src/lib/i18n';
import { orderTokens } from '../../apps/web/src/lib/catalog';
import { chromeTokens } from '../../apps/web/src/lib/layout';
import { separationPricesMarkup, shopProductsMarkup } from '../../apps/web/src/lib/render';
import { pageSchema } from '../../apps/web/src/lib/schema';
import en from '../../apps/web/src/i18n/en.json';
import siteConfig from '../../apps/web/site.config.json';

/**
 * Launch verification for the garment-printing site. Garment orders publish
 * no prices, minimum quantities, or timelines (those are confirmed per
 * order); the merged digital pages (color separation and shop, carried over
 * from the Sayed Elazamy Design storefront) are the one deliberate exception
 * and carry fixed USD prices for digital files only, pinned below. What is
 * pinned here: the confirmed print techniques and the Cairo garment-printing
 * offer in both languages, the quote-request form fields, the consent-gated
 * WhatsApp/email chain, the supplied portfolio sample images (shipped
 * under public/work, described without invented techniques or clients),
 * the digital fixed-price scope in the Terms pages, and the
 * canonical/headers invariants.
 * Nothing here writes to disk.
 */

const SITE_FILES = [
  'apps/web/index.html',
  'apps/web/ar/index.html',
  'apps/web/privacy.html',
  'apps/web/ar/privacy.html',
  'apps/web/terms.html',
  'apps/web/ar/terms.html',
  'apps/web/custom-t-shirt-printing.html',
  'apps/web/ar/custom-t-shirt-printing.html',
  'apps/web/screen-printing.html',
  'apps/web/ar/screen-printing.html',
  'apps/web/graphic-design.html',
  'apps/web/ar/graphic-design.html',
  'apps/web/garment-design.html',
  'apps/web/ar/garment-design.html',
  'apps/web/color-separation.html',
  'apps/web/ar/color-separation.html',
  'apps/web/shop.html',
  'apps/web/ar/shop.html',
  'apps/web/public/robots.txt',
  'apps/web/public/sitemap.xml',
  'apps/web/printing-guide.html',
  'apps/web/ar/printing-guide.html',
] as const;

const PAGES: { file: string; path: string }[] = [
  { file: 'apps/web/index.html', path: '/' },
  { file: 'apps/web/ar/index.html', path: '/ar/' },
  // Cloudflare Pages serves clean URLs; canonicals use /privacy, not /privacy.html.
  { file: 'apps/web/privacy.html', path: '/privacy' },
  { file: 'apps/web/ar/privacy.html', path: '/ar/privacy' },
  { file: 'apps/web/terms.html', path: '/terms' },
  { file: 'apps/web/ar/terms.html', path: '/ar/terms' },
  { file: 'apps/web/custom-t-shirt-printing.html', path: '/custom-t-shirt-printing' },
  { file: 'apps/web/ar/custom-t-shirt-printing.html', path: '/ar/custom-t-shirt-printing' },
  { file: 'apps/web/screen-printing.html', path: '/screen-printing' },
  { file: 'apps/web/ar/screen-printing.html', path: '/ar/screen-printing' },
  { file: 'apps/web/graphic-design.html', path: '/graphic-design' },
  { file: 'apps/web/ar/graphic-design.html', path: '/ar/graphic-design' },
  { file: 'apps/web/garment-design.html', path: '/garment-design' },
  { file: 'apps/web/ar/garment-design.html', path: '/ar/garment-design' },
  { file: 'apps/web/color-separation.html', path: '/color-separation' },
  { file: 'apps/web/ar/color-separation.html', path: '/ar/color-separation' },
  { file: 'apps/web/shop.html', path: '/shop' },
  { file: 'apps/web/ar/shop.html', path: '/ar/shop' },
  { file: 'apps/web/printing-guide.html', path: '/printing-guide' },
  { file: 'apps/web/ar/printing-guide.html', path: '/ar/printing-guide' },
];

const LAUNCH_ORIGIN = siteConfig.origin;
const OPERATOR_EMAIL = siteConfig.email;
const OPERATOR_WHATSAPP_DIGITS = siteConfig.whatsappNumber;
const OPERATOR_WHATSAPP_DISPLAY = siteConfig.whatsappDisplay;
const QUOTE_ORIGIN =
  siteConfig.quoteEndpoint === '' ? '' : new URL(siteConfig.quoteEndpoint).origin;

const WORK_FILES = [
  'work-cartoon-tee-design.jpg',
  'work-kids-cartoon-tee.jpg',
  'work-oversized-back-print.jpg',
  'work-stay-golden-tank.jpg',
  'work-kids-design-sheet.jpg',
  'work-boys-shorts-set.jpg',
  'work-amaretto-coffee-tee.jpg',
] as const;

function readRawFile(file: string): string {
  return readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
}

/**
 * Shared page chrome (apps/web/partials/*.html). The build injects these
 * through the <!--include:header--> / <!--include:float--> / <!--include:footer-->
 * markers; the checks below resolve them the same way, so they assert on
 * the markup the site actually ships.
 */
const PARTIALS = {
  en: {
    header: readRawFile('apps/web/partials/header.en.html'),
    float: readRawFile('apps/web/partials/float.en.html'),
    footer: readRawFile('apps/web/partials/footer.en.html'),
  },
  ar: {
    header: readRawFile('apps/web/partials/header.ar.html'),
    float: readRawFile('apps/web/partials/float.ar.html'),
    footer: readRawFile('apps/web/partials/footer.ar.html'),
  },
} as const;

/** Inline the shared chrome exactly like the Vite build does. */
function resolvePartials(content: string, file: string): string {
  const chrome = chromeTokens(file.replace(/^apps\/web\//, ''));
  const set = PARTIALS[chrome.isAr ? 'ar' : 'en'];
  const withChrome = content
    .replace('<!--include:header-->', () => set.header)
    .replace('<!--include:float-->', () => set.float)
    .replace('<!--include:footer-->', () => set.footer);
  // The shop catalog and the separation price cards are rendered from the
  // shared catalog at build time, so the fixture resolves them the same way.
  const lang = chrome.isAr ? 'ar' : 'en';
  const withCatalog = withChrome
    .replace('<!--include:products-->', () => shopProductsMarkup(lang))
    .replace('<!--include:prices-->', () => separationPricesMarkup(lang));
  return injectSchema(withCatalog, chrome);
}

/** The JSON-LD blocks the build injects through the <!--include:schema--> marker. */
function injectSchema(content: string, chrome: ReturnType<typeof chromeTokens>): string {
  const blocks = pageSchema({
    origin: LAUNCH_ORIGIN.replace(/\/+$/, ''),
    route: chrome.route,
    lang: chrome.isAr ? 'ar' : 'en',
  });
  const markup = blocks
    .map(
      (block) =>
        `<script type="application/ld+json">\n${JSON.stringify(block, null, 2).replace(/</g, '\\u003c')}\n</script>`,
    )
    .join('\n\n');
  return content.replace('<!--include:schema-->', () => markup);
}

/** Site HTML/public files are templates: __TOKEN__ placeholders are resolved from site.config.json at build time. */
function renderSiteTemplate(content: string, file = ''): string {
  const chrome = chromeTokens(file.replace(/^apps\/web\//, ''));
  const values: Record<string, string> = {
    __SITE_ORIGIN__: LAUNCH_ORIGIN.replace(/\/+$/, ''),
    // Resolved from the build clock, like the build does.
    __BUILD_YEAR__: String(new Date().getFullYear()),
    __CONTACT_EMAIL__: OPERATOR_EMAIL,
    __WHATSAPP_NUMBER__: OPERATOR_WHATSAPP_DIGITS,
    __WHATSAPP_DISPLAY__: OPERATOR_WHATSAPP_DISPLAY,
    __WHATSAPP_URL__:
      OPERATOR_WHATSAPP_DIGITS.length >= 7 ? `https://wa.me/${OPERATOR_WHATSAPP_DIGITS}` : '#',
    __ROOT__: chrome.root,
    __HOME__: chrome.home,
    __LANG_HREF__: chrome.langHref,
    // The quote endpoint and the CSP origin it adds, exactly as the build
    // derives them from site.config.json.
    __QUOTE_ENDPOINT__: siteConfig.quoteEndpoint,
    __QUOTE_CSP_ORIGIN__:
      siteConfig.quoteEndpoint === '' ? '' : ` ${new URL(siteConfig.quoteEndpoint).origin}`,
    ...orderTokens(),
  };
  return content.replace(/__[A-Z0-9_]+__/g, (token) => {
    if (!(token in values)) throw new Error(`Unknown site config token ${token} in test template`);
    return values[token]!;
  });
}

function readSiteFile(file: string): string {
  const raw = readRawFile(file);
  if (!file.endsWith('.html')) return renderSiteTemplate(raw, file);
  // Collapse whitespace: HTML collapses runs of whitespace when rendered, and
  // the source is re-wrapped by the formatter, so the assertions below must
  // not depend on where a line happens to break.
  return renderSiteTemplate(resolvePartials(raw, file), file).replace(/\s+/g, ' ');
}

interface OrganizationLd {
  '@id': string;
  name: string;
  alternateName: string;
  url: string;
  description: string;
  email: string;
  telephone: string;
  logo: { '@type': string; url: string; width: number; height: number };
  image: string;
}

/** PNG width/height live in the IHDR chunk, always first after the 8-byte signature. */
function pngSize(buf: Buffer): { width: number; height: number } {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Walk the JPEG segments until the frame header (SOFn) that carries the dimensions. */
function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1] ?? 0;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no JPEG frame header found');
}

function siteUrls(content: string): string[] {
  const withoutNamespaces = content
    .replaceAll('https://schema.org', '')
    .replaceAll('http://www.sitemaps.org/schemas/sitemap/0.9', '')
    .replaceAll('http://www.w3.org/1999/xhtml', '');
  return withoutNamespaces.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
}

describe('request -> contact chain (consent-gated, nothing auto-sent)', () => {
  const lead = validateLead({
    name: 'Dry Run',
    contact: '+20 100 123 4567',
    garment: 'tshirt',
    quantity: '50',
    neededBy: '2027-01-15',
    designStatus: 'ready',
    message: 'Front and back print.',
  });

  it('accepts a complete garment-printing request', () => {
    expect(lead.ok).toBe(true);
  });

  it('builds a wa.me link carrying the request details only with consent', () => {
    if (!lead.ok) throw new Error('fixture lead must be valid');
    const text = t(en, 'wa.text', {
      name: lead.value.name,
      garment: t(en, 'garment.tshirt'),
      quantity: lead.value.quantity,
      neededBy: lead.value.neededBy,
      design: t(en, 'design.ready'),
      message: lead.value.message,
    });
    expect(text).toContain('Garment type: T-shirts');
    expect(text).toContain('Approximate quantity: 50');
    expect(whatsappUrl('+20 100-123-4567', text, true)).toBe(
      `https://wa.me/201001234567?text=${encodeURIComponent(text)}`,
    );
    expect(whatsappUrl('+20 100-123-4567', text, false)).toBeNull();
    expect(whatsappUrl('123', text, true)).toBeNull();
  });

  it('builds a mailto fallback only with consent and a valid address', () => {
    const mail = mailtoUrl('owner@example.com', 'Quote request', 'Hello', true);
    expect(mail?.startsWith('mailto:owner@example.com?subject=')).toBe(true);
    expect(mailtoUrl('owner@example.com', 's', 'b', false)).toBeNull();
    expect(mailtoUrl('not-an-email', 's', 'b', true)).toBeNull();
  });
});

describe('garment-printing offer (both languages)', () => {
  const enHome = readSiteFile('apps/web/index.html');
  const arHome = readSiteFile('apps/web/ar/index.html');

  it('targets garment printing for Cairo businesses, teams, and events', () => {
    expect(enHome).toContain('for businesses, teams, and events in Cairo');
    expect(arHome).toContain('للشركات والفرق والفعاليات في القاهرة');
  });

  it('lists every confirmed print technique in both languages', () => {
    for (const technique of [
      'Screen printing',
      'Foam',
      'Rubber',
      'Water-based',
      'Plastisol',
      'Vinyl',
      'DTF',
    ]) {
      expect(enHome, technique).toContain(technique);
    }
    for (const technique of ['سلك سكرين', 'فوم', 'رابر', 'مائي', 'بلاستيزول', 'فينيل', 'DTF']) {
      expect(arHome, technique).toContain(technique);
    }
  });

  it('keeps the same sections and form fields in English and Arabic', () => {
    const ids = [
      'id="services"',
      'id="work"',
      'id="process"',
      'id="about"',
      'id="quote"',
      'id="faq"',
      'id="lead-form"',
      'id="lead-name"',
      'id="lead-contact"',
      'id="lead-garment"',
      'id="lead-quantity"',
      'id="lead-needed"',
      'id="lead-design"',
      'id="lead-message"',
      'id="quote-dialog"',
      'id="work-dialog-desc"',
      'id="consent"',
      'id="btn-whatsapp"',
      'id="btn-email"',
    ];
    for (const id of ids) {
      expect(enHome, id).toContain(id);
      expect(arHome, id).toContain(id);
    }
  });

  it('publishes no website-design pricing or calculator remnants', () => {
    for (const [name, content] of [
      ['en', enHome],
      ['ar', arHome],
    ] as const) {
      expect(content, name).not.toContain('calc-service');
      expect(content, name).not.toContain('حاسبة');
      expect(content, name).not.toContain('$150');
      expect(content, name).not.toContain('$300');
      expect(content, name).not.toContain('$600');
    }
    expect(enHome).not.toContain('price calculator');
    expect(enHome).not.toContain('Landing page');
  });

  it('shows the seven supplied portfolio sample images in both languages, with no slots left', () => {
    for (const [name, content] of [
      ['en', enHome],
      ['ar', arHome],
    ] as const) {
      // Count only inside the work section: the same images are legitimately
      // reused in the hero, services, and about visuals.
      const workSection = content.slice(
        content.indexOf('id="work"'),
        content.indexOf('id="process"'),
      );
      // <picture> serves AVIF/WebP sources with the JPEG as fallback, so
      // count the JPEG fallbacks: exactly one per portfolio image.
      expect(workSection.match(/\/work\/[\w-]+\.jpg/g), name).toHaveLength(WORK_FILES.length);
      expect(content, name).not.toContain('slot-badge');
      expect(content, name).not.toContain('slot-art');
      for (const file of WORK_FILES) {
        expect(content, `${name}: ${file}`).toContain(`/work/${file}`);
      }
    }
    expect(enHome).toContain('from our work');
    expect(arHome).toContain('من أعمالنا');
  });

  it('states that the cartoon artwork was redrawn and re-designed by the owner', () => {
    expect(enHome).toContain('redrawn and');
    expect(enHome).toContain('re-designed by us');
    expect(arHome).toContain('أُعيد رسمها وتصميمها من جديد');
  });

  it('ships the conversion extras: hero visual, sticky header CTA, WhatsApp float, and mobile bar', () => {
    for (const [name, content] of [
      ['en', enHome],
      ['ar', arHome],
    ] as const) {
      expect(content, name).toContain('hero-main-img');
      expect(content, name).toContain('header-cta');
      expect(content, name).toContain('wa-float');
      expect(content, name).toContain('mobile-cta');
      expect(content, name).toContain('data-garment-set=');
      expect(
        content.match(new RegExp(`https://wa\\.me/${OPERATOR_WHATSAPP_DIGITS}`, 'g'))?.length ?? 0,
        name,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('ships every referenced portfolio image under apps/web/public/work', () => {
    for (const file of WORK_FILES) {
      const url = new URL(`../../apps/web/public/work/${file}`, import.meta.url);
      expect(existsSync(url), file).toBe(true);
      expect(readFileSync(url).length, file).toBeGreaterThan(10_000);
    }
  });
});

describe('canonical / sitemap / robots consistency', () => {
  it('keeps origin and contact values in site.config.json, not icon literals in templates or main.ts', () => {
    for (const file of SITE_FILES) {
      const raw = readRawFile(file);
      expect(raw, file).toContain('__SITE_ORIGIN__');
      expect(raw, file).not.toContain(LAUNCH_ORIGIN);
      expect(raw, file).not.toContain(OPERATOR_EMAIL);
      expect(raw, file).not.toContain(OPERATOR_WHATSAPP_DIGITS);
      expect(raw, file).not.toContain(OPERATOR_WHATSAPP_DISPLAY);
    }

    // The runtime defaults live in the shared chrome module that every page
    // loads; no module may hard-code the contact values.
    for (const file of ['apps/web/src/chrome.ts', 'apps/web/src/main.ts']) {
      const source = readRawFile(file);
      expect(source, file).not.toContain(OPERATOR_WHATSAPP_DIGITS);
      expect(source, file).not.toContain(OPERATOR_EMAIL);
      // Empty explicitly-set VITE_* values must not fall back with || to a literal default.
      expect(source, file).not.toContain('VITE_WHATSAPP_NUMBER ||');
      expect(source, file).not.toContain('VITE_CONTACT_EMAIL ||');
    }
    const chrome = readRawFile('apps/web/src/chrome.ts');
    expect(chrome).toContain('siteConfig.whatsappNumber');
    expect(chrome).toContain('siteConfig.email');
  });

  it('uses only the launched origin (plus the wa.me contact link) and no placeholder', () => {
    for (const file of SITE_FILES) {
      const content = readSiteFile(file);
      expect(content, file).not.toContain('YOUR-DOMAIN');
      for (const url of siteUrls(content)) {
        if (url.startsWith('https://wa.me/')) {
          expect(url, `${file}: ${url}`).toContain(`/${OPERATOR_WHATSAPP_DIGITS}`);
          continue;
        }
        if (url.startsWith('https://formbold.com/')) {
          continue;
        }
        // The quote form posts to the configured backend (Supabase); that one
        // origin is expected, everything else must stay on the launch origin.
        if (QUOTE_ORIGIN !== '' && url.startsWith(`${QUOTE_ORIGIN}/`)) {
          continue;
        }
        expect(new URL(url).origin, `${file}: ${url}`).toBe(LAUNCH_ORIGIN);
      }
    }
  });

  it('keeps canonicals matching sitemap locs, with hreflang and robots on the same origin', () => {
    const contents = new Map<string, string>(SITE_FILES.map((f) => [f, readSiteFile(f)]));

    const canonicals = PAGES.map(({ file, path }) => {
      const match = (contents.get(file) ?? '').match(/rel="canonical" href="([^"]+)"/);
      expect(match, file).not.toBeNull();
      return { path, href: match?.[1] ?? '' };
    });
    for (const { path, href } of canonicals) {
      expect(href).toBe(`${LAUNCH_ORIGIN}${path}`);
    }

    const canonicalSet = new Set(canonicals.map((c) => c.href));
    const sitemap = contents.get('apps/web/public/sitemap.xml') ?? '';
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? '');
    expect([...locs].sort()).toEqual([...canonicalSet].sort());

    const alternates = [
      ...sitemap.matchAll(/rel="alternate" hreflang="(?:en|ar)" href="([^"]+)"/g),
    ].map((m) => m[1] ?? '');
    expect(alternates.length).toBeGreaterThan(0);
    for (const href of alternates) {
      expect(canonicalSet.has(href)).toBe(true);
    }

    const robots = contents.get('apps/web/public/robots.txt') ?? '';
    expect(robots.match(/Sitemap:\s*(\S+)/)?.[1]).toBe(`${LAUNCH_ORIGIN}/sitemap.xml`);
  });

  it('lists the same operator contact in both privacy pages, with no bracketed placeholder', () => {
    const en = readSiteFile('apps/web/privacy.html');
    const ar = readSiteFile('apps/web/ar/privacy.html');
    for (const [name, content] of [
      ['en', en],
      ['ar', ar],
    ] as const) {
      // The JSON-LD blocks legitimately contain arrays; the placeholder check
      // is about the human-readable copy and the contact anchors.
      const copy = content.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
      expect(copy, name).not.toMatch(/\[[^\]]+\]/);
      expect(content, name).toContain(LAUNCH_ORIGIN);
      expect(content, name).toContain(OPERATOR_EMAIL);
      expect(content, name).toContain(`https://wa.me/${OPERATOR_WHATSAPP_DIGITS}`);
    }
    expect(en).toContain('Celia Print');
    expect(en).toContain('Cairo, Egypt');
    expect(en).toContain('garment printing');
    expect(en).toContain('the garment type');
    // The privacy pages must state where the request goes and that uploads
    // are not received by the site itself.
    expect(en).toContain('No design files are received');
    expect(en).toContain('Supabase');
    expect(en).toContain('Send my request');
    expect(ar).toContain('سيليا برنت');
    expect(ar).toContain('القاهرة، مصر');
    expect(ar).toContain('طباعة الملابس');
    expect(ar).toContain('نوع القطعة');
    expect(ar).toContain('لا تُستقبل أي ملفات تصميم');
    expect(ar).toContain('أرسل طلبي');
  });
});

describe('site icons and social preview', () => {
  const ALL_PAGES = [
    'apps/web/index.html',
    'apps/web/ar/index.html',
    'apps/web/privacy.html',
    'apps/web/ar/privacy.html',
    'apps/web/terms.html',
    'apps/web/ar/terms.html',
    'apps/web/custom-t-shirt-printing.html',
    'apps/web/ar/custom-t-shirt-printing.html',
    'apps/web/screen-printing.html',
    'apps/web/ar/screen-printing.html',
    'apps/web/graphic-design.html',
    'apps/web/ar/graphic-design.html',
    'apps/web/garment-design.html',
    'apps/web/ar/garment-design.html',
    'apps/web/color-separation.html',
    'apps/web/ar/color-separation.html',
    'apps/web/shop.html',
    'apps/web/ar/shop.html',
  ] as const;

  it('declares the same favicon set and theme colour on every page', () => {
    for (const file of ALL_PAGES) {
      const content = readSiteFile(file);
      expect(content, file).toContain('href="/favicon.ico"');
      expect(content, file).toContain('href="/favicon.svg"');
      expect(content, file).toContain('href="/apple-touch-icon.png"');
      expect(content, file).toContain('<meta name="theme-color" content="#0e2a3f" />');
    }
  });

  it('ships real icon files (no 404 for /favicon.ico)', () => {
    const pub = (name: string) => new URL(`../../apps/web/public/${name}`, import.meta.url);

    const svg = readFileSync(pub('favicon.svg'), 'utf8');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('stroke-linecap="round"');

    const ico = readFileSync(pub('favicon.ico'));
    // ICO header: reserved 0, type 1 (icon), then the image count.
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(2);

    expect(pngSize(readFileSync(pub('apple-touch-icon.png')))).toEqual({
      width: 180,
      height: 180,
    });
    expect(pngSize(readFileSync(pub('icon-512.png')))).toEqual({ width: 512, height: 512 });
  });

  it('points og:image and twitter:image at one 1200x630 card that exists', () => {
    for (const file of ['apps/web/index.html', 'apps/web/ar/index.html']) {
      const content = readSiteFile(file);
      const og = content.match(/property="og:image" content="([^"]+)"/)?.[1];
      const twitter = content.match(/name="twitter:image" content="([^"]+)"/)?.[1];
      expect(og, file).toBe(`${LAUNCH_ORIGIN}/og-image.jpg`);
      expect(twitter, file).toBe(og);
      expect(content, file).toContain('property="og:image:width" content="1200"');
      expect(content, file).toContain('property="og:image:height" content="630"');
      expect(content, file).toContain('name="twitter:card" content="summary_large_image"');
    }

    const card = readFileSync(new URL('../../apps/web/public/og-image.jpg', import.meta.url));
    expect(jpegSize(card)).toEqual({ width: 1200, height: 630 });
    expect(card.length).toBeGreaterThan(20_000);
    expect(card.length).toBeLessThan(300_000); // keep social previews fast to fetch
  });
});

describe('Organization structured data', () => {
  // Both homepages inject the same shared partial at build time; render it
  // here with each language's description/language order, exactly as the
  // Vite plugin does, so the assertions pin the shipped structured data.
  const organization = (file: string): OrganizationLd => {
    const isAr = file.startsWith('apps/web/ar/');
    const rendered = renderSiteTemplate(
      readRawFile('apps/web/partials/organization.jsonld')
        .replace(
          '__ORG_DESCRIPTION__',
          isAr ? siteConfig.organizationDescription.ar : siteConfig.organizationDescription.en,
        )
        .replace('__ORG_LANGS__', isAr ? '"ar", "en"' : '"en", "ar"')
        .replace(
          '__ORG_KNOWS_ABOUT__',
          JSON.stringify(
            isAr
              ? [
                  'سلك سكرين',
                  'DTF',
                  'فينيل',
                  'بلاستيزول',
                  'فوم',
                  'رابر',
                  'طباعة مائية',
                  'تصميم جرافيك للملابس',
                ]
              : [
                  'Screen printing',
                  'DTF',
                  'Vinyl',
                  'Plastisol',
                  'Foam',
                  'Rubber',
                  'Water-based printing',
                  'Garment graphic design',
                ],
          ),
        ),
    );
    const block = rendered.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(block, file).not.toBeNull();
    return JSON.parse(block?.[1] ?? '{}') as OrganizationLd;
  };

  it('describes one organisation with the same @id and root url in both languages', () => {
    const en = organization('apps/web/index.html');
    const ar = organization('apps/web/ar/index.html');

    expect(en['@id']).toBe(`${LAUNCH_ORIGIN}/#organization`);
    expect(ar['@id']).toBe(en['@id']);
    expect(en.url).toBe(`${LAUNCH_ORIGIN}/`);
    expect(ar.url).toBe(en.url);
    expect(en.name).toBe('Celia Print');
    expect(en.alternateName).toBe('سيليا برنت');
    expect(ar.alternateName).toBe('سيليا برنت');
    expect(en.telephone).toBe(`+${OPERATOR_WHATSAPP_DIGITS}`);
    expect(en.email).toBe(OPERATOR_EMAIL);
  });

  it('links a logo and image that really exist on the launched origin', () => {
    const en = organization('apps/web/index.html');

    expect(en.logo.url).toBe(`${LAUNCH_ORIGIN}/icon-512.png`);
    expect(en.logo.width).toBe(512);
    expect(en.logo.height).toBe(512);
    expect(en.image).toBe(`${LAUNCH_ORIGIN}/og-image.jpg`);

    const logo = readFileSync(new URL('../../apps/web/public/icon-512.png', import.meta.url));
    expect(pngSize(logo)).toEqual({ width: 512, height: 512 });
  });
});

describe('privacy page branding', () => {
  it('presents both privacy pages as Celia Print, never as the repository name', () => {
    const pages = [
      ['en', 'apps/web/privacy.html', 'Celia Print'],
      ['ar', 'apps/web/ar/privacy.html', 'سيليا برنت'],
    ] as const;

    for (const [name, file, brand] of pages) {
      const content = readSiteFile(file);
      const title = content.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
      // The brand the visitor sees must match the site they came from; the
      // repository name belongs only to the deployed origin (canonical/hreflang).
      expect(title, name).toContain(brand);
      expect(title, name).not.toContain('2027cela');
      // The shared header carries the brand mark (letter + registration mark).
      expect(content, name).toMatch(/<span class="brand-mark"[^>]*>[^<]+/);
      expect(content, name).toContain(`<span>${brand}</span>`);
    }
  });
});

describe('Cloudflare Pages static config (public/_headers and _redirects)', () => {
  it('ships baseline security headers with no unsafe-inline/eval and immutable hashed assets', () => {
    const headers = readSiteFile('apps/web/public/_headers');
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('Strict-Transport-Security:');
    expect(headers).toContain("Content-Security-Policy: default-src 'self'");
    expect(headers).not.toContain('unsafe-inline');
    expect(headers).not.toContain('unsafe-eval');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('max-age=31536000, immutable');
  });

  it('redirects only non-canonical aliases to the canonical paths, with no SPA fallback', () => {
    const redirects = readSiteFile('apps/web/public/_redirects');
    const lines = redirects
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
    expect(lines).toEqual([
      '/ar /ar/ 301',
      '/index.html / 301',
      '/ar/index.html /ar/ 301',
      // Catch-all last: serve the custom 404 page with a real 404 status.
      // There must never be a 200 SPA fallback on this multi-page site.
      // No /privacy -> /privacy.html rule: Pages 308-redirects .html URLs to
      // their clean URL (/privacy), so such a rule would loop forever.
      '/* /404.html 404',
    ]);
    expect(redirects).not.toContain(' 200');
  });

  it('ships a bilingual custom 404 page linking home in both languages', () => {
    const url = new URL('../../apps/web/404.html', import.meta.url);
    expect(existsSync(url)).toBe(true);
    const page = readFileSync(url, 'utf8');
    expect(page).toContain('404');
    expect(page).toContain('href="/"');
    expect(page).toContain('href="/ar/"');
    expect(page).toContain('noindex');
    // The 404 page is served for any unmatched path while the browser keeps
    // the requested URL, so its assets must resolve from the site root.
    expect(page).toContain('<base href="/" />');
    // It carries the same shared chrome as every other page.
    expect(page).toContain('<!--include:header-->');
    expect(page).toContain('<!--include:footer-->');
  });
});

describe('Phase 2 accessibility, form reliability, and assets', () => {
  const css = readRawFile('apps/web/src/styles.css');
  const HOME_PAGES = ['apps/web/index.html', 'apps/web/ar/index.html'] as const;

  it('uses WCAG AA contrast colours for accent text and the WhatsApp float', () => {
    // --accent #b94e00: 5.06:1 on white, 4.67:1 on the panel colour.
    // WhatsApp float #0e7c3f with white text: 5.29:1 (hover #0b6e3f: 6.33:1).
    expect(css).toContain('--accent: #b94e00;');
    expect(css).toContain('--accent-on-dark: #ff8a3d;');
    expect(css).toContain('background: #0e7c3f;');
    expect(css).toContain('background: #0b6e3f;');
    expect(css).not.toContain('#ff7a1a');
    expect(css).not.toContain('#1faa55');
  });

  it('keeps anchored sections clear of the sticky header on desktop and mobile', () => {
    expect(css).toContain('scroll-padding-top: 5.25rem;');
    expect(css).toContain('scroll-padding-top: 7rem;');
  });

  it('prints only an open summary dialog, never a blank page', () => {
    const printBlock = css.slice(css.indexOf('@media print'));
    expect(printBlock).toContain('#quote-dialog {\n    display: none;');
    expect(printBlock).toContain('#quote-dialog[open] {');
  });

  it('wires a per-field error slot and describedby for every form field, in both languages', () => {
    for (const file of HOME_PAGES) {
      const content = readRawFile(file);
      for (const id of [
        'err-name',
        'err-contact',
        'err-garment',
        'err-quantity',
        'err-needed',
        'err-design',
        'err-message',
      ]) {
        expect(content, `${file}#${id}`).toContain(`id="${id}"`);
        expect(content, `${file} describedby ${id}`).toContain(`aria-describedby="${id}"`);
      }
      expect(content, file).toContain('id="btn-copy"');
      expect(content, file).toContain('id="copy-status"');
      expect(content, file).toContain('class="sr-only" role="alert"');
      expect(content, file).not.toContain('inputmode="email"');
      expect(content, file).not.toContain('inputmode="numeric"');
    }
  });

  it('serves AVIF/WebP via <picture> with the JPEG fallback kept, and tuned hero loading', () => {
    for (const file of HOME_PAGES) {
      const content = readRawFile(file);
      // Hero + three service cards + the team-orders card + the seven work pieces
      // + the about image.
      expect(content.match(/<picture>/g)?.length, file).toBe(14);
      expect(content, file).toContain('type="image/avif"');
      expect(content, file).toContain('type="image/webp"');
      expect(content, file).toContain('fetchpriority="high"');
    }
    for (const jpg of WORK_FILES) {
      const base = jpg.replace(/\.jpg$/, '');
      const webp = readFileSync(
        new URL(`../../apps/web/public/work/${base}.webp`, import.meta.url),
      );
      expect(webp.subarray(0, 4).toString(), base).toBe('RIFF');
      expect(webp.subarray(8, 12).toString(), base).toBe('WEBP');
      const avif = readFileSync(
        new URL(`../../apps/web/public/work/${base}.avif`, import.meta.url),
      );
      expect(avif.subarray(4, 8).toString(), base).toBe('ftyp');
      expect(avif.subarray(8, 12).toString(), base).toBe('avif');
    }
  });

  it('caches portfolio images instead of revalidating them on every visit', () => {
    const headers = readRawFile('apps/web/public/_headers');
    expect(headers).toContain('/work/*');
    expect(headers).toContain('max-age=2592000');
  });

  it('injects one shared Organization JSON-LD partial into both homepages', () => {
    for (const file of HOME_PAGES) {
      expect(readRawFile(file), file).toContain('<!--ORG_JSONLD-->');
    }
    const partial = readRawFile('apps/web/partials/organization.jsonld');
    expect(partial).toContain('application/ld+json');
    expect(partial).not.toContain(LAUNCH_ORIGIN);
    expect(partial).not.toContain(OPERATOR_EMAIL);
    expect(partial).not.toContain(OPERATOR_WHATSAPP_DIGITS);
  });

  it('keeps Arabic display typography and phone bidi isolation on the Arabic homepage', () => {
    // Balanced Arabic headings (no lone last word), pretty paragraph wraps,
    // an underlined hero accent word in place of a faux italic slant, and a
    // larger technique-strip size for Arabic glyphs.
    expect(css).toContain('text-wrap: balance');
    expect(css).toContain('text-wrap: pretty');
    expect(css).toContain('text-underline-offset: 0.24em');
    expect(css).toContain('font-size: 1.05rem;');
    expect(css).toContain('.bidi-ltr');
    // All four displayed WhatsApp numbers on the Arabic homepage are wrapped
    // so the LTR digits cannot reorder inside the RTL sentences (two in the
    // quote panel, two in the shared footer partial).
    const arHome = readSiteFile('apps/web/ar/index.html');
    expect(arHome.match(/class="bidi-ltr"/g)).toHaveLength(4);
    expect(readSiteFile('apps/web/index.html')).not.toContain('bidi-ltr');
  });
});

describe('digital color separation and shop (merged Sayed Elazamy Design offer)', () => {
  const enSeparation = readSiteFile('apps/web/color-separation.html');
  const arSeparation = readSiteFile('apps/web/ar/color-separation.html');
  const enShop = readSiteFile('apps/web/shop.html');
  const arShop = readSiteFile('apps/web/ar/shop.html');

  it('publishes the fixed USD separation prices and the free first file in both languages', () => {
    for (const [name, content] of [
      ['en', enSeparation],
      ['ar', arSeparation],
    ] as const) {
      expect(content, name).toContain('$15');
      expect(content, name).toContain('$20–$25');
      expect(content, name).toContain('12–24');
      expect(content, name).toContain(name === 'en' ? 'Vodafone Cash' : 'فودافون كاش');
      expect(content, name).toContain('PayPal');
      // The scope sentence that keeps garment pricing per-order-only:
      // fixed prices must never read as garment prices.
      expect(content, name).toContain(name === 'en' ? 'href="/shop"' : 'href="/ar/shop"');
    }
    expect(enSeparation).toContain('first separation is free');
    expect(enSeparation).toContain('Garment-printing orders in Egypt are');
    expect(enSeparation).toContain('still priced per order');
    expect(arSeparation).toContain('أول فصل ألوان مجانًا');
    expect(arSeparation).toContain('طلبات طباعة الملابس داخل مصر فتظل');
  });

  it('lists every shop product with its verified price and a WhatsApp order link', () => {
    for (const [name, content] of [
      ['en', enShop],
      ['ar', arShop],
    ] as const) {
      // Product names stay in English on both pages, except the halftone
      // pack, whose Arabic heading leads with the Arabic name.
      const products =
        name === 'en'
          ? [
              'The Great Outdoors',
              'Dog Dad',
              'But First, Coffee',
              'Teachers Plant Seeds',
              'Summer of Football 2026',
              'NEXT 2',
              'OSPIUMO / SNKIMO',
              'Halftone Pattern Pack Vol.1',
            ]
          : [
              'The Great Outdoors',
              'Dog Dad',
              'But First, Coffee',
              'Teachers Plant Seeds',
              'Summer of Football 2026',
              'NEXT 2',
              'OSPIUMO / SNKIMO',
              'حزمة أنماط الهالفتون',
            ];
      for (const product of products) {
        expect(content, `${name}: ${product}`).toContain(product);
      }
      for (const price of ['$15', '$19', '$9', '$39']) {
        expect(content, `${name}: ${price}`).toContain(price);
      }
      // 8 products + the white-label bundle, each with its own order link.
      expect(
        content.match(new RegExp(`https://wa\\.me/${OPERATOR_WHATSAPP_DIGITS}`, 'g'))?.length ?? 0,
        name,
      ).toBeGreaterThanOrEqual(9);
    }
    expect(enShop).toContain('commercial license');
    expect(arShop).toContain('ترخيص تجاري');
    // The 3-step ordering path (pick -> confirm/pay -> receive files) that
    // replaces automated checkout on both shop pages.
    expect(enShop).toContain('How ordering works');
    expect(enShop).toContain('Receive the files.');
    expect(arShop).toContain('كيف يتم الطلب');
    expect(arShop).toContain('استلم الملفات.');
  });

  it('publishes Service and Product structured data that mirrors the visible offers', () => {
    interface OfferLd {
      price?: number;
      priceCurrency?: string;
      priceSpecification?: { minPrice: number; maxPrice: number; priceCurrency: string };
      seller?: { '@id': string };
    }
    interface ServiceLd {
      '@type': string;
      inLanguage: string;
      provider: { '@id': string };
      offers: OfferLd[];
    }
    interface ItemListLd {
      '@type': string;
      itemListElement: { item: { '@type': string; offers: OfferLd } }[];
    }
    const ldBlocks = (content: string): Record<string, unknown>[] =>
      [...content.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
        (m) => JSON.parse(m[1] ?? '{}') as Record<string, unknown>,
      );

    for (const [name, content, lang] of [
      ['en', enSeparation, 'en'],
      ['ar', arSeparation, 'ar'],
    ] as const) {
      const service = ldBlocks(content).find((b) => b['@type'] === 'Service') as
        ServiceLd | undefined;
      expect(service, name).toBeDefined();
      expect(service!.inLanguage).toBe(lang);
      expect(service!.provider['@id']).toContain('/#organization');
      expect(service!.offers).toHaveLength(3);
      expect(service!.offers[0]?.price).toBe(15);
      expect(service!.offers[0]?.priceCurrency).toBe('USD');
      expect(service!.offers[1]?.priceSpecification).toEqual({
        '@type': 'PriceSpecification',
        minPrice: 20,
        maxPrice: 25,
        priceCurrency: 'USD',
      });
      expect(service!.offers[2]?.price).toBe(15);
    }

    const shopPrices = [15, 15, 15, 15, 19, 15, 19, 9, 39];
    for (const [name, content, lang] of [
      ['en', enShop, 'en'],
      ['ar', arShop, 'ar'],
    ] as const) {
      const list = ldBlocks(content).find((b) => b['@type'] === 'ItemList') as
        ItemListLd | undefined;
      expect(list, name).toBeDefined();
      expect(list!.itemListElement).toHaveLength(9);
      expect(list!.itemListElement.map((li) => li.item.offers.price)).toEqual(shopPrices);
      for (const li of list!.itemListElement) {
        expect(li.item['@type']).toBe('Product');
        expect(li.item.offers.priceCurrency).toBe('USD');
        expect(li.item.offers.seller?.['@id']).toContain('/#organization');
      }
      expect(
        (ldBlocks(content).find((b) => b['@type'] === 'ItemList') as { inLanguage?: string })
          ?.inLanguage,
      ).toBe(lang);
    }
  });

  it('wires the separation file advisor into both color-separation pages only', () => {
    for (const [name, content] of [
      ['en', enSeparation],
      ['ar', arSeparation],
    ] as const) {
      expect(content, name).toContain('id="sep-artwork"');
      expect(content, name).toContain('id="sep-garment"');
      expect(content, name).toContain('id="sep-need"');
      expect(content, name).toContain('id="sep-result"');
      expect(content, name).toContain('id="sep-cta"');
      expect(content, name).toContain('/src/separation-advisor.ts');
    }
    // The advisor script is a color-separation-page entry only; the shop
    // pages stay script-free static documents.
    expect(enShop).not.toContain('separation-advisor');
    expect(arShop).not.toContain('separation-advisor');
    for (const dictFile of ['apps/web/src/i18n/en.json', 'apps/web/src/i18n/ar.json']) {
      const dict = readRawFile(dictFile);
      for (const key of [
        'sep.result.spot.title',
        'sep.result.simulated.title',
        'sep.result.dtf.title',
        'sep.result.vectorize.title',
        'sep.underbase',
        'sep.ctaMessage',
      ]) {
        expect(dict, `${dictFile}: ${key}`).toContain(`"${key}"`);
      }
    }
  });

  it('carves the digital fixed prices out of the Terms (both languages)', () => {
    const enTerms = readSiteFile('apps/web/terms.html');
    const arTerms = readSiteFile('apps/web/ar/terms.html');
    expect(enTerms).toContain('Digital items');
    expect(enTerms).toContain('fixed USD prices');
    expect(enTerms).toContain('garment-printing order');
    expect(arTerms).toContain('المنتجات الرقمية');
    expect(arTerms).toContain('الأسعار الثابتة بالدولار');
    expect(arTerms).toContain('طلب طباعة ملابس');
  });

  it('is linked from both homepages (services note and footer)', () => {
    for (const [file, separationHref, shopHref] of [
      ['apps/web/index.html', 'href="/color-separation"', 'href="/shop"'],
      ['apps/web/ar/index.html', 'href="/ar/color-separation"', 'href="/ar/shop"'],
    ] as const) {
      const content = readSiteFile(file);
      expect(content, file).toContain(separationHref);
      expect(content, file).toContain(shopHref);
    }
  });
});

describe('the shared chrome initializes on every page', () => {
  const chromeSource = readRawFile('apps/web/src/chrome.ts');

  /** The entry scripts a page loads, and whether they reach chrome.ts. */
  function entryScripts(file: string): string[] {
    return [...readRawFile(file).matchAll(/<script type="module" src="([^"]+)"/g)].map(
      (m) => m[1] ?? '',
    );
  }

  /** Does this module reach the shared chrome (it is chrome, or imports it)? */
  function reachesChrome(entry: string): boolean {
    if (entry === '/src/chrome.ts') return true;
    const rel = entry.replace(/^\//, '');
    const source = readRawFile(`apps/web/${rel}`);
    return /from '\.\/chrome'|from '\.\.\/chrome'|import '\.\/chrome'/.test(source);
  }

  it('initializes itself, because it is the only entry script on the sub-pages', () => {
    // A top-level call — not one nested in a function. The sub-pages load
    // chrome.ts directly and nothing else would ever call initChrome(),
    // which silently leaves the mobile menu dead on twelve pages.
    expect(chromeSource).toMatch(/\ninitChrome\(\);\n/);
    expect(chromeSource).toContain('if (initialized) return;');
  });

  it('is reached by the entry script of every page', () => {
    const pages = [
      'apps/web/index.html',
      'apps/web/ar/index.html',
      'apps/web/privacy.html',
      'apps/web/ar/privacy.html',
      'apps/web/terms.html',
      'apps/web/ar/terms.html',
      'apps/web/custom-t-shirt-printing.html',
      'apps/web/ar/custom-t-shirt-printing.html',
      'apps/web/screen-printing.html',
      'apps/web/ar/screen-printing.html',
      'apps/web/graphic-design.html',
      'apps/web/ar/graphic-design.html',
      'apps/web/garment-design.html',
      'apps/web/ar/garment-design.html',
      'apps/web/color-separation.html',
      'apps/web/ar/color-separation.html',
      'apps/web/shop.html',
      'apps/web/ar/shop.html',
      'apps/web/printing-guide.html',
      'apps/web/ar/printing-guide.html',
    ];
    for (const file of pages) {
      const entries = entryScripts(file);
      expect(entries.length, file).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(reachesChrome(entry), `${file}: ${entry}`).toBe(true);
      }
    }
  });
});

describe('the copyright year follows the build', () => {
  it('is a build-time token, not a hand-written year', () => {
    for (const rel of ['apps/web/partials/footer.en.html', 'apps/web/partials/footer.ar.html']) {
      const text = readRawFile(rel);
      expect(text, rel).toContain('© __BUILD_YEAR__');
      expect(text, rel).not.toMatch(/© 20\d\d/);
    }
  });

  it('resolves to the current year in the built site', () => {
    const built = new URL('../../apps/web/dist/index.html', import.meta.url);
    if (!existsSync(built)) return; // the build has not run in this checkout
    const html = readFileSync(built, 'utf8');
    expect(html).toContain(`© ${new Date().getFullYear()}`);
    expect(html).not.toContain('© __BUILD_YEAR__');
  });
});

describe('the inner-page stylesheet is not loaded by the homepages', () => {
  const homepages = ['apps/web/index.html', 'apps/web/ar/index.html'];

  const innerPages = [
    'apps/web/privacy.html',
    'apps/web/ar/privacy.html',
    'apps/web/terms.html',
    'apps/web/ar/terms.html',
    'apps/web/custom-t-shirt-printing.html',
    'apps/web/ar/custom-t-shirt-printing.html',
    'apps/web/screen-printing.html',
    'apps/web/ar/screen-printing.html',
    'apps/web/graphic-design.html',
    'apps/web/ar/graphic-design.html',
    'apps/web/garment-design.html',
    'apps/web/ar/garment-design.html',
    'apps/web/color-separation.html',
    'apps/web/ar/color-separation.html',
    'apps/web/shop.html',
    'apps/web/ar/shop.html',
    'apps/web/printing-guide.html',
    'apps/web/ar/printing-guide.html',
    'apps/web/404.html',
  ];

  it('keeps the inner-page rules out of the shared stylesheet', () => {
    // pages.css holds the rules for the inner pages only. If they drift back
    // into styles.css, every visitor to the homepage downloads ~8 KB of
    // render-blocking CSS it can never use — which is what the Lighthouse
    // gate measures on the home page.
    const shared = readRawFile('apps/web/src/styles.css');
    const inner = readRawFile('apps/web/src/pages.css');
    expect(inner).toContain('.page-hero');
    expect(inner).toContain('.product-card');
    expect(shared).not.toContain('.page-hero {');
    expect(shared).not.toContain('.product-card {');
  });

  it('loads the inner-page stylesheet on the inner pages only', () => {
    for (const file of homepages) {
      expect(readRawFile(file), file).not.toContain('pages.css');
      expect(readRawFile(file), file).toContain('/src/styles.css');
    }
    for (const file of innerPages) {
      expect(readRawFile(file), file).toContain('/src/styles.css');
      expect(readRawFile(file), file).toContain('/src/pages.css');
    }
  });

  it('scopes the inner-page rules so they cannot reach the homepages', () => {
    // A rule that is not scoped to an inner-page class would leak into the
    // Arabic home page, which shares .section-num with the inner pages.
    const inner = readRawFile('apps/web/src/pages.css');
    expect(inner).not.toMatch(/^\[dir='rtl'\] \.section-num \{/m);
    expect(inner).toContain("[dir='rtl'] .page-section > .section-num {");
  });
});

describe('international sales copy on the three sales pages', () => {
  const enShop = readSiteFile('apps/web/shop.html');
  const arShop = readSiteFile('apps/web/ar/shop.html');
  const enSeparation = readSiteFile('apps/web/color-separation.html');
  const arSeparation = readSiteFile('apps/web/ar/color-separation.html');
  const enApparel = readSiteFile('apps/web/custom-t-shirt-printing.html');
  const arApparel = readSiteFile('apps/web/ar/custom-t-shirt-printing.html');

  it('leads the shop with the outcome the buyer gets', () => {
    expect(enShop).toContain('Press-ready designs that print right the first time');
    expect(enShop).toContain('What lands in your inbox');
    expect(enShop).toContain('named Pantone spot screens');
  });

  it('states the shop formats, channels, resolution, and license before ordering', () => {
    for (const phrase of [
      'Open, editable source files',
      'Named spot channels',
      'Print-ready resolution',
      'A commercial license',
      'no per-print fee',
    ]) {
      expect(enShop, phrase).toContain(phrase);
    }
  });

  it('leads the separation page with the press outcome and the screen count', () => {
    expect(enSeparation).toContain('Separations that burn clean and print right the first time');
    expect(enSeparation).toContain('One screen per layer');
    expect(enSeparation).toContain('300 DPI PSD');
    expect(enSeparation).toContain('True Pantone spot channels, one per screen');
    expect(enSeparation).toContain('Per-screen PDF proof');
  });

  it('tells the garment customer exactly what to send for an accurate quote', () => {
    expect(enApparel).toContain('Your design, printed right');
    expect(enApparel).toContain('What we need from you to quote accurately');
    expect(enApparel).toContain('300 DPI at the final print size');
    for (const phrase of ['Your artwork', 'Your colors', 'Print positions', 'Quantity']) {
      expect(enApparel, phrase).toContain(phrase);
    }
  });

  it('states what the garment customer receives, with the price confirmed in writing', () => {
    expect(enApparel).toContain('What you get');
    expect(enApparel).toContain('Approval before production');
    expect(enApparel).toContain('A written price and timeline');
    expect(enApparel).not.toContain('$');
  });

  it('keeps the Arabic pages in step with the English copy', () => {
    expect(arShop).toContain('ما الذي يصل إلى بريدك');
    expect(arShop).toContain('ترخيص تجاري');
    expect(arSeparation).toContain('عدد قنوات الألوان');
    expect(arApparel).toContain('ما الذي نطلبه منك لنعطيك عرضًا دقيقًا');
    expect(arApparel).toContain('ما الذي تستلمه');
  });

  it('keeps the same section structure in both languages', () => {
    const sections = (content: string): number =>
      content.match(/<section class="page-section">/g)?.length ?? 0;
    expect(sections(enShop)).toBe(sections(arShop));
    expect(sections(enSeparation)).toBe(sections(arSeparation));
    expect(sections(enApparel)).toBe(sections(arApparel));
  });
});

describe('the downloadable guides are real guides, not placeholders', () => {
  /**
   * The two guides: the English one and the Arabic one. The Arabic file
   * keeps its words as glyph ids, so both are read back through the text
   * they draw rather than by looking for wording in the raw bytes.
   */
  const GUIDES = [
    {
      id: 'english',
      source: 'apps/web/public/guide/guide-content.html',
      pdf: 'apps/web/public/guide/printing-guide.pdf',
      sourcePhrases: ['The 4 techniques explained', 'Comparison Table'],
      phrases: [
        'Free T-Shirt Printing Guide',
        'Screen Printing',
        'DTF',
        'DTG',
        'Vinyl',
        'How to Prep Your Artwork',
        'Comparison Table',
        'Color Separation',
      ],
    },
    {
      id: 'arabic',
      source: 'apps/web/public/guide/guide-content.ar.html',
      pdf: 'apps/web/public/guide/printing-guide.ar.pdf',
      sourcePhrases: ['شرح التقنيات الأربع', 'جدول المقارنة'],
      phrases: [
        'دليل طباعة التيشيرت المجاني',
        'طباعة الشاشة',
        'DTF',
        'DTG',
        'فينيل',
        'كيف تجهّز ملفك',
        'جدول المقارنة',
        'فصل الألوان',
      ],
    },
  ] as const;

  for (const guide of GUIDES) {
    describe(`the ${guide.id} guide`, () => {
      /** The text the PDF draws on its pages. */
      function pdfText(): string {
        return extractPdfText(readFileSync(new URL(`../../${guide.pdf}`, import.meta.url)));
      }

      it('ships a real four-page PDF', () => {
        const bytes = readFileSync(new URL(`../../${guide.pdf}`, import.meta.url));
        expect(bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
        const raw = bytes.toString('latin1');
        expect(raw.match(/\/Type \/Page /g)?.length ?? 0).toBe(4);
        expect(bytes.byteLength).toBeGreaterThan(10_000);
        // The placeholder that used to ship here said so in as many words.
        expect(raw.toLowerCase()).not.toContain('placeholder');
      });

      it('carries the guide content a visitor is promised', () => {
        const text = pdfText();
        for (const phrase of guide.phrases) {
          expect(text, phrase).toContain(phrase);
        }
      });

      it('is generated from the guide source, not hand-edited', () => {
        // The committed PDF must match what the generator produces from
        // the guide source, so the two can never drift apart.
        const source = readRawFile(guide.source);
        for (const phrase of guide.sourcePhrases) {
          expect(source, phrase).toContain(phrase);
        }
        expect(() =>
          execFileSync(process.execPath, ['scripts/build-guide-pdf.mjs', '--check'], {
            cwd: fileURLToPath(new URL('../../', import.meta.url)),
            stdio: 'pipe',
          }),
        ).not.toThrow();
      });
    });
  }

  it('embeds the Arabic font, so the Arabic guide reads without it', () => {
    const raw = readFileSync(
      new URL('../../apps/web/public/guide/printing-guide.ar.pdf', import.meta.url),
    ).toString('latin1');
    // The Arabic face travels inside the file: a TrueType program and the
    // font descriptor that points at it.
    expect(raw).toContain('/Subtype /CIDFontType2');
    expect(raw).toContain('/FontFile2');
    expect(raw).toContain('/Subtype /Type0');
  });

  it('links each guide from its own page and both from each page', () => {
    expect(readRawFile('apps/web/printing-guide.html')).toContain('/guide/printing-guide.pdf');
    expect(readRawFile('apps/web/ar/printing-guide.html')).toContain(
      '/guide/printing-guide.ar.pdf',
    );
    for (const rel of ['apps/web/printing-guide.html', 'apps/web/ar/printing-guide.html']) {
      expect(readRawFile(rel), rel).toContain('/guide/printing-guide.ar.pdf');
      expect(readRawFile(rel), rel).toContain('/guide/printing-guide.pdf');
    }
    for (const guide of GUIDES) {
      expect(existsSync(new URL(`../../${guide.pdf}`, import.meta.url)), guide.pdf).toBe(true);
    }
  });
});

describe('the guides carry real clickable links', () => {
  /**
   * The links of the two guides are checked as PDF annotations — the objects
   * a reader clicks — and not by looking for addresses in the body text: a
   * guide whose links only look like links in its text has no links at all.
   */
  const LINKED_GUIDES = [
    {
      id: 'english',
      source: 'apps/web/public/guide/guide-content.html',
      pdf: 'apps/web/public/guide/printing-guide.pdf',
      links: ['/color-separation', '/shop'],
    },
    {
      id: 'arabic',
      source: 'apps/web/public/guide/guide-content.ar.html',
      pdf: 'apps/web/public/guide/printing-guide.ar.pdf',
      links: ['/ar/color-separation', '/ar/shop'],
    },
  ] as const;

  for (const guide of LINKED_GUIDES) {
    describe(`the ${guide.id} guide`, () => {
      /** The annotations of the guide PDF. */
      function annotations(): ReturnType<typeof extractPdfLinks> {
        return extractPdfLinks(readFileSync(new URL(`../../${guide.pdf}`, import.meta.url)));
      }

      it('declares the links in the guide source', () => {
        const source = readRawFile(guide.source);
        for (const href of guide.links) {
          expect(source, href).toContain(`href="${href}"`);
        }
      });

      it('turns every link of the source into a clickable area', () => {
        const source = readRawFile(guide.source);
        const declared = [...source.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(
          (match) => match[1] ?? '',
        );
        expect(declared.length).toBeGreaterThan(0);
        const opened = new Set(annotations().map((link) => link.uri));
        for (const href of declared) {
          expect(opened, `${guide.id}: ${href}`).toContain(`${LAUNCH_ORIGIN}${href}`);
        }
      });

      it('points every link at the live site and at nothing else', () => {
        for (const link of annotations()) {
          expect(link.uri, guide.id).toMatch(
            new RegExp(`^${LAUNCH_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`),
          );
        }
      });

      it('keeps every clickable area on the page it belongs to', () => {
        const links = annotations();
        expect(links.length).toBeGreaterThanOrEqual(guide.links.length);
        for (const link of links) {
          const [x0, y0, x1, y1] = link.rect;
          expect(x1, guide.id).toBeGreaterThan(x0);
          expect(y1, guide.id).toBeGreaterThan(y0);
          expect(x0, guide.id).toBeGreaterThanOrEqual(0);
          expect(y0, guide.id).toBeGreaterThanOrEqual(0);
          // A4 at 72 points to the inch.
          expect(x1, guide.id).toBeLessThanOrEqual(595.28);
          expect(y1, guide.id).toBeLessThanOrEqual(841.89);
          expect(link.page, guide.id).toBeGreaterThanOrEqual(1);
          expect(link.page, guide.id).toBeLessThanOrEqual(4);
        }
      });
    });
  }
});
