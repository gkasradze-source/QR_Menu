import { describe, expect, it } from 'vitest';
import { cleanInfoTr, infoText, isVenueTag, parseWords, tagName, venueTags, word, WORD_KEYS } from '../../src/lib/words';
import { homeColorVars, parseHome } from '../../src/lib/home';
import { translateHtml } from '../../src/lib/admin-i18n';

describe('guest words', () => {
  it('reads as built in when empty', () => {
    const W = parseWords('{}');
    expect(word(W, 'u:menu', 'en')).toBe('Menu');
    expect(word(W, 'f:callWaiter', 'ru')).toBe('Позвать официанта');
  });
  it('uses the owner wording per language, else the built-in text', () => {
    const W = parseWords(JSON.stringify({ w: { 'u:fullMenu': { en: 'Food & drinks', ka: '  ' } } }));
    expect(word(W, 'u:fullMenu', 'en')).toBe('Food & drinks');
    expect(word(W, 'u:fullMenu', 'ru')).toBe('Всё меню');
    expect(word(W, 'u:fullMenu', 'ka')).toBe('სრული მენიუ');
  });
  it('drops unknown keys, the allergen notes and wording that loses {n}', () => {
    const W = parseWords(JSON.stringify({ w: { 'u:nope': { en: 'x' }, 'f:alSafety': { en: 'x' }, 'u:searchCount': { en: 'Search', ru: 'Найти среди {n}' } } }));
    expect(W.w['u:nope']).toBeUndefined();
    expect(W.w['f:alSafety']).toBeUndefined();
    expect(W.w['u:searchCount']).toEqual({ ru: 'Найти среди {n}' });
    expect(WORD_KEYS).not.toContain('f:alSafety');
  });
  it('survives broken json', () => {
    expect(parseWords('{oops')).toEqual({ w: {}, tags: {}, custom: [] });
  });
});

describe('dish tags', () => {
  const W = parseWords(JSON.stringify({
    tags: { spicy: { en: 'Hot' } },
    custom: [{ id: 'cdraught1', name: { en: 'Draught', ka: 'ჩამოსასხმელი' } }, { id: 'bad id', name: { en: 'x' } }, { id: 'cempty12', name: {} }],
  }));
  it('keeps valid own tags after the built-in ones', () => {
    expect(venueTags(W)).toEqual(['vegan', 'vegetarian', 'spicy', 'nuts', 'new', 'signature', 'cdraught1']);
    expect(isVenueTag(W, 'cdraught1')).toBe(true);
    expect(isVenueTag(W, 'cempty12')).toBe(false);
  });
  it('names tags in each language with fallbacks', () => {
    expect(tagName(W, 'spicy', 'en')).toBe('Hot');
    expect(tagName(W, 'spicy', 'ru')).toBe('Острое');
    expect(tagName(W, 'cdraught1', 'ka')).toBe('ჩამოსასხმელი');
    expect(tagName(W, 'cdraught1', 'de')).toBe('Draught');
  });
});

describe('info texts per language', () => {
  it('falls back to English, then the main text', () => {
    const tr = cleanInfoTr({ hours: { en: 'Daily 12–24', ru: '' }, junk: { en: 'x' } });
    expect(tr).toEqual({ hours: { en: 'Daily 12–24' } });
    expect(infoText(tr, 'hours', 'ყოველდღე 12–24', 'en')).toBe('Daily 12–24');
    // no Russian: English, not the Georgian main text
    expect(infoText(tr, 'hours', 'ყოველდღე 12–24', 'ru')).toBe('Daily 12–24');
    expect(infoText({}, 'hours', 'ყოველდღე 12–24', 'ru')).toBe('ყოველდღე 12–24');
  });
});

describe('front page colours and fonts', () => {
  it('keeps the look’s own unless set', () => {
    const h = parseHome('{"on":true}');
    expect([h.accent, h.lines, h.headFont, h.textFont]).toEqual([null, null, 'auto', 'sans']);
    expect(homeColorVars(h)).toBe('');
  });
  it('accepts hex colours and known fonts only', () => {
    const h = parseHome(JSON.stringify({ accent: '#AA0011', lines: 'red;x', headFont: 'serif', textFont: 'comic' }));
    expect(h.accent).toBe('#aa0011');
    expect(h.lines).toBeNull();
    expect(h.headFont).toBe('serif');
    expect(h.textFont).toBe('sans');
    expect(homeColorVars(h)).toBe(';--lp-acc:#aa0011');
  });
});

describe('Russian admin leaves data-nt alone', () => {
  it('skips marked text and attributes, nested too', () => {
    const tr = (s: string) => (s.trim() === 'Back' ? s.replace('Back', 'Назад') : s);
    expect(translateHtml('<p>Back <span data-nt>Back <b>Back</b></span> Back<input data-nt placeholder="Back"><input placeholder="Back"></p>', tr))
      .toBe('<p>Назад <span data-nt>Back <b>Back</b></span> Назад<input data-nt placeholder="Back"><input placeholder="Назад"></p>');
  });
});
