/**
 * Which page a quote request came from.
 *
 * Every service page links to the quote form with `?from=<slug>`
 * (e.g. `/?from=graphic-design#quote`). The value is read from the URL of the
 * page the visitor is already on, so the site can tell the operator which page
 * produced each enquiry **without** analytics, cookies, or any stored state:
 * the line simply travels inside the message the visitor sends themselves.
 *
 * Only a plain slug is accepted. Anything else (a path, markup, a long string)
 * falls back to the page's own path, so a crafted link cannot inject text into
 * the request summary. The result is displayed as text only.
 */

/** A page slug such as `graphic-design` — never a path, query, or markup. */
export const SOURCE_SLUG = /^[a-z0-9-]{2,40}$/;

/**
 * Resolve the source label for the current page.
 *
 * @param search   `window.location.search` (may be empty, with or without "?").
 * @param pathname `window.location.pathname` — the fallback when there is no
 *                 valid `from` value (for example the home page itself).
 */
export function requestSource(search: string, pathname: string): string {
  const fallback = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const from = new URLSearchParams(search).get('from')?.trim();
  return from && SOURCE_SLUG.test(from) ? `/${from}` : fallback;
}
