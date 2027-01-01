import { describe, expect, it } from 'vitest';
import { requestSource, SOURCE_SLUG } from './source';

/**
 * The quote form records which page sent the visitor, so the operator can
 * count enquiries per page without analytics, cookies, or stored state. The
 * value must stay a plain label: a crafted link may not smuggle text into the
 * message the visitor sends.
 */
describe('requestSource', () => {
  it('turns a service-page link into a readable source label', () => {
    expect(requestSource('?from=graphic-design', '/')).toBe('/graphic-design');
    expect(requestSource('?from=garment-design', '/ar/')).toBe('/garment-design');
    expect(requestSource('?from=custom-t-shirt-printing', '/')).toBe('/custom-t-shirt-printing');
  });

  it('ignores unrelated query parameters', () => {
    expect(requestSource('?utm_source=instagram&from=shop', '/')).toBe('/shop');
  });

  it('falls back to the page path when no source was carried', () => {
    expect(requestSource('', '/')).toBe('/');
    expect(requestSource('', '/ar/')).toBe('/ar/');
    expect(requestSource('?from=', '/ar/')).toBe('/ar/');
  });

  it('rejects anything that is not a plain slug', () => {
    for (const raw of [
      'https://evil.example/x',
      '/graphic-design',
      '../../etc/passwd',
      'graphic design',
      'Graphic-Design',
      '<script>alert(1)</script>',
      'a',
      'x'.repeat(41),
    ]) {
      expect(requestSource(`?from=${encodeURIComponent(raw)}`, '/ar/'), raw).toBe('/ar/');
    }
  });

  it('accepts lowercase slugs of two to forty characters', () => {
    expect(SOURCE_SLUG.test('graphic-design')).toBe(true);
    expect(SOURCE_SLUG.test('shop')).toBe(true);
    expect(SOURCE_SLUG.test('a')).toBe(false);
  });
});
