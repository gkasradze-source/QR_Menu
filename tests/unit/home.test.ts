import { describe, expect, it } from 'vitest';
import { cleanHref, parseHome, perLang, pick, starterHome } from '../../src/lib/home';

describe('front page settings', () => {
  it('is off, light, with no tiles when nothing is stored', () => {
    const h = parseHome('{}');
    expect(h).toMatchObject({ on: false, look: 'light', hero: null, tiles: [] });
    expect(parseHome('not json').on).toBe(false);
  });
  it('drops what a guest page must never render', () => {
    const h = parseHome(JSON.stringify({
      on: true, look: 'dark', hero: '../x', kicker: { en: '  Hi  ', xx: 'no' },
      tiles: [
        { id: 'a', title: { en: 'Beer' }, photo: 'abcdef0123456789abcd', to: { kind: 'cat', id: 'c_1' } },
        { id: 'b', to: { kind: 'url', href: 'javascript:alert(1)' } },
        { id: 'c', to: { kind: 'page', body: { en: 'Line 1\r\nLine 2' } } },
      ],
    }));
    expect(h.on).toBe(true); expect(h.look).toBe('dark'); expect(h.hero).toBeNull();
    expect(h.kicker).toEqual({ en: 'Hi' });
    expect(h.tiles[0]).toMatchObject({ photo: 'abcdef0123456789abcd', to: { kind: 'cat', id: 'c_1' } });
    expect(h.tiles[1]!.to).toEqual({ kind: 'menu' });
    expect(h.tiles[2]!.to).toEqual({ kind: 'page', body: { en: 'Line 1\nLine 2' } });
  });
  it('keeps at most 8 tiles', () => {
    expect(parseHome(JSON.stringify({ tiles: Array.from({ length: 12 }, () => ({})) })).tiles).toHaveLength(8);
  });
  it('accepts web, phone and mail links only', () => {
    expect(cleanHref('instagram.com/erdinger')).toBe('https://instagram.com/erdinger');
    expect(cleanHref('tel:+995 555 12 34')).toBe('tel:+995 555 12 34');
    expect(cleanHref('data:text/html,x')).toBe('');
  });
  it('falls back to English, then the main language', () => {
    expect(pick({ en: 'Beer', ka: 'ლუდი' }, 'ru', 'ka')).toBe('Beer');
    expect(pick({ ka: 'ლუდი' }, 'ru', 'ka')).toBe('ლუდი');
    expect(perLang({ en: 'Same' }, ['ka', 'en', 'ru'], 'ka')).toBe('Same');
    expect(perLang({ en: 'Beer', ka: 'ლუდი' }, ['ka', 'en', 'ru'], 'ka')).toEqual(['ლუდი', 'Beer', 'Beer']);
  });
  it('starts a new venue with one tile per section, off', () => {
    const h = starterHome([{ id: 's1', name: { en: 'Dishes' } }, { id: 's2', name: { en: 'Drinks' } }]);
    expect(h.on).toBe(false);
    expect(h.tiles.map((t) => t.to)).toEqual([{ kind: 'cat', id: 's1' }, { kind: 'cat', id: 's2' }]);
  });
});

import { photoInUse, type AdminCategory, type AdminItem } from '../../src/lib/db/admin';
describe('the picture guests see for a category', () => {
  const item = (id: string, photoKey: string | null, visible = true) => ({ id, photoKey, visible }) as AdminItem;
  const cat = (o: Partial<AdminCategory>) => ({ photoKey: null, visible: true, items: [], children: [], ...o }) as AdminCategory;
  it('is the cover when there is one', () => {
    expect(photoInUse(cat({ photoKey: 'cover', items: [item('a', 'dish')] }))).toEqual({ key: 'cover', from: null });
  });
  it('else the first shown dish photo, own dishes before sub-categories, hidden ones skipped', () => {
    const c = cat({ items: [item('a', null), item('b', 'hidden', false)], children: [cat({ visible: false, items: [item('x', 'off')] }), cat({ items: [item('c', 'sub')] })] });
    expect(photoInUse(c)).toMatchObject({ key: 'sub', from: { id: 'c' } });
  });
  it('is nothing when no dish has a photo', () => { expect(photoInUse(cat({ items: [item('a', null)] }))).toBeNull(); });
});
