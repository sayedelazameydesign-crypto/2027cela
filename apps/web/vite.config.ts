import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { orderTokens } from './src/lib/catalog.ts';
import { llmsCatalogSection } from './src/lib/llms.ts';
import { chromeTokens } from './src/lib/layout.ts';
import { separationPricesMarkup, shopProductsMarkup } from './src/lib/render.ts';
import { pageSchema } from './src/lib/schema.ts';

interface SiteConfigFile {
  origin: string;
  email: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  organizationDescription: { en: string; ar: string };
  /** Supabase edge function that receives quote requests ("" disables it). */
  quoteEndpoint: string;
}

const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const webRoot = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const siteConfig = JSON.parse(
  readFileSync(new URL('./site.config.json', import.meta.url), 'utf8'),
) as SiteConfigFile;

// Shared Organization JSON-LD, injected at build time into both homepages
// (see the <!--ORG_JSONLD--> marker) so the structured data cannot drift
// between the English and Arabic pages.
const organizationJsonLd = readFileSync(
  new URL('./partials/organization.jsonld', import.meta.url),
  'utf8',
);

// Shared page chrome (header, footer, floating CTAs). The markup lives in
// apps/web/partials/*.html and is injected at build time through the
// <!--include:header--> / <!--include:float--> / <!--include:footer-->
// markers, so every page carries the exact same "Print Atelier" layout and
// the two languages cannot drift apart.
const partials = {
  en: {
    header: readFileSync(new URL('./partials/header.en.html', import.meta.url), 'utf8'),
    footer: readFileSync(new URL('./partials/footer.en.html', import.meta.url), 'utf8'),
    float: readFileSync(new URL('./partials/float.en.html', import.meta.url), 'utf8'),
  },
  ar: {
    header: readFileSync(new URL('./partials/header.ar.html', import.meta.url), 'utf8'),
    footer: readFileSync(new URL('./partials/footer.ar.html', import.meta.url), 'utf8'),
    float: readFileSync(new URL('./partials/float.ar.html', import.meta.url), 'utf8'),
  },
} as const;

/**
 * Replace an <!--include:…--> marker with a shared partial, keeping the
 * marker's own indentation so the generated HTML stays tidy.
 */
function injectPartial(html: string, marker: string, markup: string): string {
  const pattern = new RegExp(`^([ \\t]*)${marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm');
  return html.replace(pattern, (_match, pad: string) =>
    markup
      .trimEnd()
      .split('\n')
      // Blank separator lines stay blank instead of collecting trailing spaces.
      .map((line) => (line.trim() === '' ? '' : pad + line))
      .join('\n'),
  );
}

function hasOwn(env: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(env, key);
}

/**
 * JSON-LD blocks for a page, generated from the shared catalog so the
 * structured data can never disagree with the visible prices and questions.
 * "<" is escaped so a "</script>" inside a description can never break out
 * of the script block.
 */
function schemaMarkup(chrome: ReturnType<typeof chromeTokens>): string {
  const blocks = pageSchema({
    origin: siteConfig.origin.replace(/\/+$/, ''),
    route: chrome.route,
    lang: chrome.isAr ? 'ar' : 'en',
  });
  return blocks
    .map(
      (block) =>
        `<script type="application/ld+json">\n${JSON.stringify(block, null, 2).replace(/</g, '\\u003c')}\n</script>`,
    )
    .join('\n\n');
}

/**
 * Render __TOKEN__ placeholders in the static HTML/public files from
 * site.config.json. Optional VITE_* build variables override the config when
 * present (including explicitly empty, which disables that contact channel
 * in the bundle and hides the static anchors via main.ts).
 */
function siteConfigPlugin(env: Record<string, string>): Plugin {
  const origin = siteConfig.origin.replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(origin)) {
    throw new Error(`Invalid site origin in apps/web/site.config.json: ${siteConfig.origin}`);
  }

  const email = (
    hasOwn(env, 'VITE_CONTACT_EMAIL') ? (env.VITE_CONTACT_EMAIL ?? '') : siteConfig.email
  ).trim();
  const whatsappRaw = hasOwn(env, 'VITE_WHATSAPP_NUMBER')
    ? (env.VITE_WHATSAPP_NUMBER ?? '')
    : siteConfig.whatsappNumber;
  const whatsappDigits = whatsappRaw.replace(/\D/g, '');
  const whatsappValid = whatsappDigits.length >= 7;
  const configDigits = siteConfig.whatsappNumber.replace(/\D/g, '');

  // The quote form posts here. An empty value disables the direct path, so the
  // form falls back to the preview + WhatsApp/email flow (see src/lib/submit.ts).
  const quoteEndpointRaw = (
    hasOwn(env, 'VITE_QUOTE_ENDPOINT') ? (env.VITE_QUOTE_ENDPOINT ?? '') : siteConfig.quoteEndpoint
  ).trim();
  let quoteEndpoint = '';
  let quoteOrigin = '';
  if (quoteEndpointRaw !== '') {
    let parsed: URL;
    try {
      parsed = new URL(quoteEndpointRaw);
    } catch {
      throw new Error(`Invalid quote endpoint in apps/web/site.config.json: ${quoteEndpointRaw}`);
    }
    if (!/^https?:$/.test(parsed.protocol)) {
      throw new Error(`Quote endpoint must be http(s): ${quoteEndpointRaw}`);
    }
    quoteEndpoint = parsed.toString();
    quoteOrigin = parsed.origin;
  }

  const values: Record<string, string> = {
    __SITE_ORIGIN__: origin,
    __QUOTE_ENDPOINT__: quoteEndpoint,
    // Injected into the Content-Security-Policy so only this origin is
    // reachable from the browser besides the site itself.
    __QUOTE_CSP_ORIGIN__: quoteOrigin === '' ? '' : ` ${quoteOrigin}`,
    // The copyright year follows the build clock, so a footer written in
    // one year does not claim another year after it has been rebuilt.
    __BUILD_YEAR__: String(new Date().getFullYear()),
    __CONTACT_EMAIL__: email,
    __WHATSAPP_NUMBER__: whatsappDigits,
    __WHATSAPP_DISPLAY__: whatsappValid
      ? whatsappDigits === configDigits
        ? siteConfig.whatsappDisplay
        : `+${whatsappDigits}`
      : '',
    __WHATSAPP_URL__: whatsappValid ? `https://wa.me/${whatsappDigits}` : '#',
    // The pre-filled order messages come from the shared catalog, so the
    // price a customer sees in the message is always the published price.
    ...orderTokens(),
  };

  const render = (
    input: string,
    label: string,
    extraValues: Record<string, string> = {},
  ): string => {
    const allValues = { ...values, ...extraValues };
    let output = input;
    // Disabled channels must not leave empty/invalid JSON-LD contact fields behind.
    if (!whatsappValid) {
      output = output.replace(/^\s*"telephone":\s*"\+__WHATSAPP_NUMBER__",\s*\n/gm, '');
    }
    if (!email) {
      output = output.replace(/^\s*"email":\s*"__CONTACT_EMAIL__",\s*\n/gm, '');
    }
    return output.replace(/__[A-Z0-9_]+__/g, (token) => {
      // Vite rewrites srcset asset URLs through its own __VITE_*__
      // placeholders around transformIndexHtml; leave those untouched.
      if (token.startsWith('__VITE_')) return token;
      if (!(token in allValues)) {
        throw new Error(`Unknown site config token ${token} in ${label}`);
      }
      return allValues[token]!;
    });
  };

  let outDir = resolve(webRoot, 'dist');

  return {
    name: 'site-config',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html, ctx) {
      const chrome = chromeTokens(ctx.path === '/' ? '/index.html' : ctx.path);
      const isAr = chrome.isAr;
      const withPartials = injectPartial(
        injectPartial(
          injectPartial(
            injectPartial(html, '<!--include:header-->', partials[isAr ? 'ar' : 'en'].header),
            '<!--include:float-->',
            partials[isAr ? 'ar' : 'en'].float,
          ),
          '<!--include:footer-->',
          partials[isAr ? 'ar' : 'en'].footer,
        ),
        '<!--include:schema-->',
        schemaMarkup(chrome),
      );
      const withPartial = withPartials.replace('<!--ORG_JSONLD-->', () =>
        organizationJsonLd.trimEnd(),
      );
      // The shop catalog and the color-separation price cards are rendered
      // from the shared catalog, so the visible prices, the "what you
      // receive" specs, and the structured data can never drift apart.
      const withCatalog = injectPartial(
        injectPartial(
          withPartial,
          '<!--include:products-->',
          shopProductsMarkup(isAr ? 'ar' : 'en'),
        ),
        '<!--include:prices-->',
        separationPricesMarkup(isAr ? 'ar' : 'en'),
      );
      return render(withCatalog, 'HTML', {
        __ROOT__: chrome.root,
        __HOME__: chrome.home,
        __LANG_HREF__: chrome.langHref,
        __ORG_DESCRIPTION__: isAr
          ? siteConfig.organizationDescription.ar
          : siteConfig.organizationDescription.en,
        __ORG_LANGS__: isAr ? '"ar", "en"' : '"en", "ar"',
        __ORG_KNOWS_ABOUT__: JSON.stringify(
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
      });
    },
    closeBundle() {
      // Public-dir files (robots.txt/sitemap.xml/llms.txt) are copied as-is by Vite,
      // so resolve their tokens after the bundle/public copy has been written.
      for (const rel of ['robots.txt', 'sitemap.xml', 'llms.txt', '_headers']) {
        const file = join(outDir, rel);
        if (!existsSync(file)) continue;
        let content = readFileSync(file, 'utf8');
        // /llms.txt quotes the published prices and questions, so they are
        // generated from the same catalog as the pages and the JSON-LD.
        content = content.replace('<!--include:catalog-->', () => llmsCatalogSection());
        writeFileSync(file, render(content, rel));
      }
    },
  };
}

// base "./" keeps asset paths relative, so the same build works on any host or sub-path.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, '');
  return {
    // Read the repo-root .env (same file the CLI loads) for VITE_* overrides.
    envDir: repoRoot,
    base: './',
    plugins: [siteConfigPlugin(env)],
    build: {
      rollupOptions: {
        input: {
          index: page('./index.html'),
          privacy: page('./privacy.html'),
          terms: page('./terms.html'),
          customTShirt: page('./custom-t-shirt-printing.html'),
          screenPrinting: page('./screen-printing.html'),
          graphicDesign: page('./graphic-design.html'),
          garmentDesign: page('./garment-design.html'),
          colorSeparation: page('./color-separation.html'),
          shop: page('./shop.html'),
          printingGuide: page('./printing-guide.html'),
          notFound: page('./404.html'),
          arIndex: page('./ar/index.html'),
          arPrivacy: page('./ar/privacy.html'),
          arTerms: page('./ar/terms.html'),
          arCustomTShirt: page('./ar/custom-t-shirt-printing.html'),
          arScreenPrinting: page('./ar/screen-printing.html'),
          arGraphicDesign: page('./ar/graphic-design.html'),
          arGarmentDesign: page('./ar/garment-design.html'),
          arColorSeparation: page('./ar/color-separation.html'),
          arShop: page('./ar/shop.html'),
          arPrintingGuide: page('./ar/printing-guide.html'),
        },
      },
    },
    // Allow the sandbox preview host; the server is bound to 0.0.0.0.
    server: { host: '0.0.0.0', allowedHosts: true },
    preview: { host: '0.0.0.0', allowedHosts: true },
  };
});
