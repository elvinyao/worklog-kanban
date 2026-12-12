import { messages } from './messages';
export { messages };
export type MessageKey = keyof typeof messages;
export type Locale = 'zh' | 'en' | 'ja';
export const localeTags: Record<Locale, string> = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP' };
export const isLocale = (value: unknown): value is Locale => value === 'zh' || value === 'en' || value === 'ja';

export function detectLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split(/[-_]/)[0];
    if (isLocale(base)) return base;
  }
  return 'en';
}

export const browserLanguages = (): readonly string[] =>
  typeof navigator !== 'undefined' && navigator.languages?.length
    ? navigator.languages
    : typeof navigator !== 'undefined' && navigator.language
      ? [navigator.language]
      : ['en'];

export function translate(locale: Locale, key: MessageKey, params: Record<string, string | number> = {}): string {
  return messages[key][{ zh: 0, en: 1, ja: 2 }[locale]]!.replace(
    /\{(\w+)\}/g,
    (match, name: string) => Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}

export function formatTime(locale: Locale, value: number): string {
  return new Intl.DateTimeFormat(localeTags[locale], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value));
}

export function formatDate(locale: Locale, value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf())
    ? value
    : new Intl.DateTimeFormat(localeTags[locale], { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(parsed);
}
