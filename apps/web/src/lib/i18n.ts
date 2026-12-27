import en from '../i18n/en.json';
import ar from '../i18n/ar.json';

export type Lang = 'en' | 'ar';
export type Dict = Record<string, string>;

export function dictFor(lang: Lang): Dict {
  return lang === 'ar' ? ar : en;
}

/** Look up a message and fill {placeholders}. A missing key is shown as the key itself. */
export function t(dict: Dict, key: string, vars: Record<string, string> = {}): string {
  const template = dict[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? `{${name}}`);
}
