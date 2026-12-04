import { describe, expect, it } from 'vitest';
import { adminLangOf, translateHtml, translator } from '../../src/lib/admin-i18n';

describe('Russian admin', () => {
  const tr = translator({ 'Sold out': 'Нет в наличии', 'Move {x} up': 'Поднять «{x}»', '{p} · sold out': '{p} · нет в наличии', 'no size': 'без размера', 'From the POS: {x} at {p} ₾.': 'Из POS: {x}, {p} ₾.' });
  it('translates exact text and patterns, keeping the spaces around it', () => {
    expect(tr('  Sold out\n')).toBe('  Нет в наличии\n');
    expect(tr('Move ხარჩო up')).toBe('Поднять «ხარჩო»');
    expect(tr('12 ₾ · sold out')).toBe('12 ₾ · нет в наличии');
    expect(tr('From the POS: no size at 18 ₾.')).toBe('Из POS: без размера, 18 ₾.');
    expect(tr('Something new')).toBe('Something new');
  });
  it('translates page text and visible attributes, never scripts, styles or typed text', () => {
    const html = `<html lang="en"><body><button aria-label="Move ხარჩო up" title="Sold out">Sold out</button><script>var s = 'Sold out';</script><textarea>Sold out</textarea><input value="Sold out"></body></html>`;
    expect(translateHtml(html, tr)).toBe(`<html lang="ru"><body><button aria-label="Поднять «ხარჩო»" title="Нет в наличии">Нет в наличии</button><script>var s = 'Sold out';</script><textarea>Sold out</textarea><input value="Sold out"></body></html>`);
  });
  it('picks the language from the switch, else the browser (Georgian, English or Russian), else English', () => {
    expect(adminLangOf('ru', 'en-US')).toBe('ru');
    expect(adminLangOf(undefined, 'ru-RU,ru;q=0.9,en;q=0.8')).toBe('ru');
    expect(adminLangOf(undefined, 'ka-GE,ka;q=0.9,en;q=0.8')).toBe('ka');
    expect(adminLangOf('ka', 'ru-RU')).toBe('ka');
    expect(adminLangOf(undefined, 'de-DE,de;q=0.9')).toBe('en');
    expect(adminLangOf(undefined, null)).toBe('en');
  });
});

describe('Georgian admin', () => {
  it('has every key the Russian admin has, with the same placeholders', async () => {
    const { RU } = await import('../../src/lib/admin-ru');
    const { KA } = await import('../../src/lib/admin-ka');
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(RU)) {
      expect(KA[k], k).toBeTypeOf('string');
      expect(ph(KA[k]!), k).toBe(ph(k));
    }
  });
});

describe('adminDate', () => {
  it('writes Georgian dates by hand, in Georgia time', async () => {
    const { adminDate } = await import('../../src/lib/i18n');
    expect(adminDate(new Date('2026-12-03T22:06:00Z'), 'ka', true)).toBe('4 დეკ, 02:06');
    expect(adminDate(new Date('2026-11-21T12:00:00Z'), 'ka', false, true)).toBe('21 ნოე');
  });
});
