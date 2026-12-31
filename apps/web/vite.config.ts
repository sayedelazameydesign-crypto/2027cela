import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

interface SiteConfigFile {
  origin: string;
  email: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  organizationDescription: { en: string; ar: string };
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

function hasOwn(env: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(env, key);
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

  const values: Record<string, string> = {
    __SITE_ORIGIN__: origin,
    __CONTACT_EMAIL__: email,
    __WHATSAPP_NUMBER__: whatsappDigits,
    __WHATSAPP_DISPLAY__: whatsappValid
      ? whatsappDigits === configDigits
        ? siteConfig.whatsappDisplay
        : `+${whatsappDigits}`
      : '',
    __WHATSAPP_URL__: whatsappValid ? `https://wa.me/${whatsappDigits}` : '#',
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
      const isAr = /(^|\/)ar(\/|$)/.test(ctx.path);
      const withPartial = html.replace('<!--ORG_JSONLD-->', () => organizationJsonLd.trimEnd());
      return render(withPartial, 'HTML', {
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
      for (const rel of ['robots.txt', 'sitemap.xml', 'llms.txt']) {
        const file = join(outDir, rel);
        if (!existsSync(file)) continue;
        writeFileSync(file, render(readFileSync(file, 'utf8'), rel));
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
          colorSeparation: page('./color-separation.html'),
          shop: page('./shop.html'),
          arIndex: page('./ar/index.html'),
          arPrivacy: page('./ar/privacy.html'),
          arTerms: page('./ar/terms.html'),
          arCustomTShirt: page('./ar/custom-t-shirt-printing.html'),
          arScreenPrinting: page('./ar/screen-printing.html'),
          arColorSeparation: page('./ar/color-separation.html'),
          arShop: page('./ar/shop.html'),
        },
      },
    },
    // Allow the sandbox preview host; the server is bound to 0.0.0.0.
    server: { host: '0.0.0.0', allowedHosts: true },
    preview: { host: '0.0.0.0', allowedHosts: true },
  };
});
