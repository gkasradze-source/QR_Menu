import { describe, expect, it } from 'vitest';
import { labelTexts, pickLang } from '../../src/lib/i18n';

describe('size labels', () => {
  it('translates words and units, keeps measures', () => {
    expect(labelTexts('glass 30 ml')).toEqual({ ka: 'ჭიქა 30 მლ', en: 'Glass 30 ml', ru: 'Бокал 30 мл' });
    expect(labelTexts('1 L')).toEqual({ ka: '1 ლ', en: '1 L', ru: '1 л' });
    expect(labelTexts('Bottle')).toEqual({ ka: 'ბოთლი', en: 'Bottle', ru: 'Бутылка' });
  });
  it('leaves unknown text alone and empty labels empty', () => {
    expect(labelTexts('Ростов XL')).toEqual({ ka: 'Ростов XL', en: 'Ростов XL', ru: 'Ростов XL' });
    expect(labelTexts('')).toEqual({ ka: '', en: '', ru: '' });
  });
});

describe('language detection', () => {
  it('picks a supported language, maps nearby languages to Russian', () => {
    expect(pickLang('ka-GE,ka;q=0.9', 'ka')).toBe('ka');
    expect(pickLang('uk-UA,uk;q=0.9', 'ka')).toBe('ru');
    expect(pickLang('de-DE,de;q=0.9', 'ka')).toBe('en');
    expect(pickLang(null, 'ka')).toBe('ka');
  });
});

describe('guest languages', () => {
  it('picks a phone language the venue offers, else English or Russian', async () => {
    const { pickLang, uiText, tagText } = await import('../../src/lib/i18n');
    expect(pickLang('tr-TR,tr;q=0.9', 'ka', ['ka', 'en', 'ru', 'tr'])).toBe('tr');
    expect(pickLang('tr-TR,tr;q=0.9', 'ka')).toBe('en');
    expect(pickLang('iw-IL', 'ka', ['ka', 'en', 'ru', 'he'])).toBe('he');
    expect(pickLang('uk-UA', 'ka')).toBe('ru');
    expect(uiText('soldOut', 'de')).toBe('Ausverkauft');
    expect(tagText('spicy', 'he')).toBe('חריף');
    expect(tagText('spicy', 'ru')).toBe('Острое');
  });
});
