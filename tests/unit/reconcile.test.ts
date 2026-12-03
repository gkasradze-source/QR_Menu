import { beforeEach, describe, expect, it } from 'vitest';
import { makeBlobs, makeDb } from '../helpers/sqlite-d1';
import { applySnapshot, loadState } from '../../src/lib/import/apply';
import { diffMenu } from '../../src/lib/import/diff';
import { adoptSizesFromNames, suggestPairs } from '../../src/lib/import/reconcile';
import type { MenuSnapshot, SnapshotItem } from '../../src/lib/import/types';

const V = 'v';
const item = (key: string, name: string, cat: string, minor: number, label = '', posId?: string): SnapshotItem =>
  ({ key, name, categoryPath: [cat], prices: [{ label, minor }], rows: [1], ...(posId ? { posId } : {}) });
const snap = (items: SnapshotItem[]): MenuSnapshot => ({ adapter: 'file', lang: 'ka', stableIds: false, categories: [], items, issues: [], rowCount: items.length });

describe('first import over a seeded menu', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => {
    db = makeDb();
    db.raw.exec(`
      INSERT INTO venues (id, slug, name, default_lang) VALUES ('v', 'v', 'V', 'ka');
      INSERT INTO categories (id, venue_id, position, source) VALUES ('c_w', 'v', 1, 'pos'), ('c_m', 'v', 2, 'pos');
      INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('c_w', 'v', 'ka', 'ვისკი', 1), ('c_m', 'v', 'ka', 'ძირითადი', 1);
      INSERT INTO items (id, venue_id, category_id, position, source, photo_key) VALUES ('i_mac', 'v', 'c_w', 1, 'pos', 'ph1'), ('i_chk', 'v', 'c_m', 1, 'pos', 'ph2');
      INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES ('i_mac', 'v', 'ka', 'Macallan 12 Y.O.', 1), ('i_chk', 'v', 'ka', 'წიწილა შემწვარი', 1);
      INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed, source_hash) VALUES ('i_chk', 'v', 'en', 'Roasted chicken', 1, '');
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, position) VALUES ('p1', 'i_mac', 'v', 'glass 50 ml', 5000, 0), ('p2', 'i_chk', 'v', 'small', 2500, 0);
    `);
  });

  it('reads a size written into a one-size dish name as that dish’s size, not a new dish', async () => {
    const state = await loadState(db, V);
    const { snapshot, adopted } = adoptSizesFromNames(snap([item('a', 'Macallan 12 Y.O. glass 50 ml', 'ვისკი', 5200)]), state);
    expect(adopted).toBe(1);
    const d = diffMenu(snapshot, state);
    expect(d.added).toHaveLength(0);
    expect(d.changed[0]!.prices).toEqual([{ label: 'glass 50 ml', from: 5000, to: 5200 }]);
  });

  it('suggests a "same dish?" pair, and a confirmed pair keeps the photo and the name guests know', async () => {
    const blobs = makeBlobs();
    const s = snap([item('a', 'Macallan 12 Y.O.', 'ვისკი', 5000, 'glass 50 ml'), item('b', 'წიწილა შემწვარი (ნახევარი)', 'ძირითადი', 2500, '', 'POS-77')]);
    const state = await loadState(db, V);
    const pairs = suggestPairs(diffMenu(s, state), state);
    expect(pairs).toEqual([expect.objectContaining({ key: 'b', itemId: 'i_chk' })]);
    await applySnapshot(db, blobs as never, { venueId: V, snapshot: { ...s, links: { b: 'i_chk' } }, syncRunId: 'r1', userId: null });
    const rows = db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE venue_id = 'v'`).get() as { n: number };
    expect(rows.n).toBe(2);
    const chk = db.raw.prepare(`SELECT i.pos_id, i.photo_key, t.name, t.name_override FROM items i JOIN item_translations t ON t.item_id = i.id AND t.lang = 'ka' WHERE i.id = 'i_chk'`).get();
    expect(chk).toEqual({ pos_id: 'POS-77', photo_key: 'ph2', name: 'წიწილა შემწვარი (ნახევარი)', name_override: 'წიწილა შემწვარი' });
  });
});
