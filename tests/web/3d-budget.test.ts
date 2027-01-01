import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../apps/web/src/i18n/en.json';
import ar from '../../apps/web/src/i18n/ar.json';

/**
 * Phase 0 proof-of-concept guards (docs/3d-roadmap.md): the 3D engine must
 * stay out of every page's critical path, the strict CSP must not gain a
 * WASM/eval exception for it, the experimental pages must stay unpublished
 * (noindex, out of the sitemap), and both languages must carry the same
 * studio strings. Nothing here writes to disk.
 */

function readSource(rel: string): string {
  return readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
}

describe('3D proof of concept', () => {
  it('loads Three.js only through a dynamic import in the stage module', () => {
    const ui = readSource('apps/web/src/3d/studio-ui.ts');
    const stage = readSource('apps/web/src/3d/stage.ts');
    // The light entry never statically imports the engine...
    expect(ui).toContain("await import('./stage')");
    expect(ui).not.toMatch(/from\s+['"]three['"]/);
    // ...and the stage module is where the engine actually lives.
    expect(stage).toMatch(/from\s+['"]three['"]/);
    // Homepage and shared chrome must not reference the 3D code at all.
    for (const file of ['apps/web/src/main.ts', 'apps/web/src/chrome.ts', 'apps/web/index.html']) {
      expect(readSource(file), file).not.toContain('3d/');
      expect(readSource(file), file).not.toContain("from 'three'");
    }
  });

  it('keeps the CSP free of eval/WASM exceptions for the preview', () => {
    const headers = readSource('apps/web/public/_headers');
    expect(headers).not.toContain('unsafe-eval');
    expect(headers).not.toContain('wasm-unsafe-eval');
    for (const file of ['apps/web/src/3d/studio-ui.ts', 'apps/web/src/3d/stage.ts']) {
      const source = readSource(file);
      // Actual usage, not a comment that merely names the forbidden thing.
      expect(source, file).not.toMatch(/\blocalStorage\s*\./);
      expect(source, file).not.toMatch(/\bsessionStorage\s*\./);
      expect(source, file).not.toContain("'unsafe-eval'");
      expect(source, file).not.toContain('"unsafe-eval"');
    }
  });

  it('keeps the experimental pages noindex and out of the sitemap', () => {
    for (const file of ['apps/web/3d-preview.html', 'apps/web/ar/3d-preview.html']) {
      const html = readSource(file);
      expect(html, file).toContain('content="noindex, follow"');
      expect(html, file).not.toContain('rel="canonical"');
    }
    for (const file of [
      'apps/web/custom-t-shirt-printing.html',
      'apps/web/ar/custom-t-shirt-printing.html',
    ]) {
      expect(readSource(file), file).toContain('id="studio-stage"');
      expect(readSource(file), file).toContain('for="studio-garment"');
      expect(readSource(file), file).toContain('for="studio-position"');
    }
    expect(readSource('apps/web/public/sitemap.xml')).not.toContain('3d-preview');
    expect(readSource('apps/web/public/robots.txt')).not.toContain('3d-preview');
  });

  it('publishes no prices, quantities, or timelines in the studio copy', () => {
    const enStudio = Object.entries(en).filter(([k]) => k.startsWith('studio.'));
    const arStudio = Object.entries(ar).filter(([k]) => k.startsWith('studio.'));
    expect(enStudio.length).toBeGreaterThan(10);
    const joined = [...enStudio, ...arStudio].map(([, v]) => v).join(' ');
    expect(joined).not.toMatch(/\$\d|\bUSD\b|minimum order|delivery within|working days/i);
  });

  it('keeps the studio strings in parity between English and Arabic', () => {
    const enKeys = Object.keys(en)
      .filter((k) => k.startsWith('studio.'))
      .sort();
    const arKeys = Object.keys(ar)
      .filter((k) => k.startsWith('studio.'))
      .sort();
    expect(arKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(ar[key as keyof typeof ar], key).toBeTypeOf('string');
      expect((ar[key as keyof typeof ar] ?? '').length, key).toBeGreaterThan(0);
    }
  });
});
