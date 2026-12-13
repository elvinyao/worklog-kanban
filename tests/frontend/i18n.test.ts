import { describe, expect, it } from 'vitest';
import { detectLocale, messages, translate } from '../../src/shared/i18n';

describe('i18n', () => {
  it('matches browser preferences in order including regional variants', () => {
    expect(detectLocale(['fr-FR', 'ja-JP', 'en-US'])).toBe('ja');
    expect(detectLocale(['zh-Hant-TW', 'en-GB'])).toBe('zh');
    expect(detectLocale(['en-GB', 'ja'])).toBe('en');
    expect(detectLocale(['de-DE'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });

  it('covers every locale and substitutes parameters literally', () => {
    const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    for (const [key, values] of Object.entries(messages)) {
      expect(key).toMatch(/^[a-z][A-Za-z0-9]*(?:\.[a-z][A-Za-z0-9]*)+$/);
      expect(values).toHaveLength(3);
      for (const value of values) {
        expect(value.trim()).not.toBe('');
        expect(placeholders(value)).toEqual(placeholders(values[0]));
      }
    }
    expect(translate('en', 'overlay.cardToggle')).toBe('Card previews');
    expect(translate('ja', 'overlay.cardToggle')).toBe('カードプレビュー');
    expect(translate('en', 'preview.lastLoaded', { time: '10:00:00' })).toBe('Updated 10:00:00');
  });
});
