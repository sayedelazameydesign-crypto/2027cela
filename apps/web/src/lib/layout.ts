/**
 * Locale-aware tokens for the shared page chrome (apps/web/partials/*.html).
 *
 * The Vite build (apps/web/vite.config.ts) and the launch-readiness test
 * (tests/web/launch-readiness.test.ts) both resolve the chrome this way, so
 * the generated links can never disagree between the shipped site and the
 * checks that guard it.
 */

export interface ChromeTokens {
  /** Locale home: "/" (English) or "/ar/" (Arabic). */
  root: string;
  /**
   * Prefix for the homepage section anchors: empty on the homepage itself
   * (so it stays a same-document "#services" link and the scroll spy keeps
   * working) and the locale root on sub-pages (so "/#services" points back
   * at the homepage sections).
   */
  home: string;
  /** The same page in the other language ("/shop" <-> "/ar/shop"). */
  langHref: string;
  /** Clean public route of the page ("/shop", "/ar/shop", ...). */
  route: string;
  /** True for the Arabic tree. */
  isAr: boolean;
}

/** Resolve the chrome tokens for one HTML page. */
export function chromeTokens(htmlPath: string): ChromeTokens {
  const slug = htmlPath.replace(/^\/+/, '').replace(/\.html$/, '');
  // Clean public route of an HTML page inside apps/web ("shop.html" -> "/shop").
  const route = slug === 'index' ? '/' : slug === 'ar' || slug === 'ar/index' ? '/ar/' : `/${slug}`;
  const isAr = route === '/ar/' || route.startsWith('/ar/');
  const root = isAr ? '/ar/' : '/';
  const isIndex = route === '/' || route === '/ar/';
  const langHref = isAr
    ? route === '/ar/'
      ? '/'
      : route.replace(/^\/ar/, '')
    : route === '/'
      ? '/ar/'
      : `/ar${route}`;
  // The 404 page is served for any unmatched path, so there is no Arabic
  // counterpart to switch to — it links to the Arabic home page instead.
  const resolvedLangHref = slug === '404' ? '/ar/' : langHref;
  return { root, home: isIndex ? '' : root, langHref: resolvedLangHref, route, isAr };
}
