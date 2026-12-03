import { beforeEach, describe, expect, it } from 'vitest';
import { makeBlobs, makeDb } from '../helpers/sqlite-d1';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/lib/csv';
import { labelTexts } from '../../src/lib/i18n';
import { ALL_PRESET_LABELS, SIZE_PRESETS, asSizeLabel, splitSizeFromName } from '../../src/lib/sizes';
import { normalizeRows } from '../../src/lib/import/normalize';
import { validate } from '../../src/lib/import/validate';
import { fileAdapter } from '../../src/lib/import/adapters/file';
import { applySnapshot, rollbackTo } from '../../src/lib/import/apply';
import { loadAdminMenu, removeItem, removedItems, restoreItem, saveItem, createManualItem, type ItemEdit } from '../../src/lib/db/admin';
import { loadPublicMenu } from '../../src/lib/db/menu';
import type { ColumnMap } from '../../src/lib/import/types';

describe('size labels in three languages', () => {
  it('reads Georgian and Russian labels from a POS, and units written without a space', () => {
    expect(labelTexts('ბოთლი')).toEqual({ ka: 'ბოთლი', en: 'Bottle', ru: 'Бутылка' });
    expect(labelTexts('бокал')).toMatchObject({ ka: 'ჭიქა', en: 'Glass' });
    expect(labelTexts('500ml')).toEqual({ ka: '500 მლ', en: '500 ml', ru: '500 мл' });
    expect(labelTexts('200 gr')).toEqual({ ka: '200 გრ', en: '200 g', ru: '200 г' });
    expect(labelTexts('0,5 ლ')).toEqual({ ka: '0,5 ლ', en: '0,5 L', ru: '0,5 л' });
  });
  it('writes Russian decimals with a comma and keeps later words lower case', () => {
    expect(labelTexts('bottle 0.75 L')).toEqual({ ka: 'ბოთლი 0.75 ლ', en: 'Bottle 0.75 L', ru: 'Бутылка 0,75 л' });
    expect(labelTexts('5 pcs')).toEqual({ ka: '5 ც', en: '5 pcs', ru: '5 шт' });
  });
  it('translates whole phrases whose grammar differs', () => {
    expect(labelTexts('half portion')).toEqual({ ka: 'ნახევარი პორცია', en: 'Half portion', ru: 'Пол порции' });
  });
  it('every preset label is fully translated', () => {
    expect(ALL_PRESET_LABELS.length).toBeGreaterThan(40);
    for (const l of ALL_PRESET_LABELS) {
      const t = labelTexts(l);
      expect(t.ka, l).not.toBe(l);
      expect(t.ka, l).not.toMatch(/[a-z]{2,}/i);
      expect(t.ru, l).not.toMatch(/[a-z]{2,}/i);
    }
    for (const g of SIZE_PRESETS) for (const s of g.sets) for (const l of s.labels) expect(ALL_PRESET_LABELS).toContain(l);
  });
});

describe('sizes written in dish names', () => {
  it('finds a size at the end of a name', () => {
    expect(splitSizeFromName('Saperavi (glass)')).toEqual({ base: 'Saperavi', label: 'glass' });
    expect(splitSizeFromName('Erdinger Dunkel 0.5 L')).toEqual({ base: 'Erdinger Dunkel', label: '0.5 L' });
    expect(splitSizeFromName('Borjomi, 0.5')).toEqual({ base: 'Borjomi', label: '0.5 L' });
    expect(splitSizeFromName('ხინკალი 1 ც')).toEqual({ base: 'ხინკალი', label: '1 ც' });
    expect(splitSizeFromName('Chacha 50ml')).toEqual({ base: 'Chacha', label: '50ml' });
    expect(splitSizeFromName('Mtsvadi - 300 გრ')).toEqual({ base: 'Mtsvadi', label: '300 გრ' });
  });
  it('leaves names that only look like sizes alone', () => {
    expect(splitSizeFromName('Pizza 4 cheese')).toBeNull();
    expect(splitSizeFromName('Pizza 4')).toBeNull();
    expect(splitSizeFromName('Glass')).toBeNull();
    expect(splitSizeFromName('Khachapuri Adjaruli')).toBeNull();
    expect(asSizeLabel('12')).toBeNull();
  });
  it('joins rows into one dish only when two rows share the name', () => {
    const t = parseCsv(readFileSync(join(import.meta.dirname, '../fixtures/sizes-in-names.csv'), 'utf8'));
    const s = normalizeRows(t, { posId: 'Code', name: 'Name', category: 'Category', price: 'Price' }, { lang: 'en' });
    const view = s.items.map((i) => [i.name, i.prices.map((p) => `${p.label}=${p.minor}`).join(' ')]);
    expect(view).toEqual([
      ['Saperavi', 'glass=1500 bottle=7000'],
      ['Kindzmarauli', 'ჭიქა=1400 ბოთლი=6500'],
      ['Erdinger Weissbier', '0.33 L=800 0.4 L=1000 0.5 L=1200'],
      ['Borjomi 0.5', '=400'],
      ['Khinkali', '1 pc=190 5 pcs=900'],
      ['Pizza 4 cheese', '=2400'],
    ]);
    // each size keeps its own POS ID
    expect(s.items[2]!.prices.map((p) => p.posId)).toEqual(['B-1', 'B-2', 'B-3']);
    expect(s.issues.map((i) => i.code)).toEqual(['sizes_from_names']);
    // shown in the preview, but no tick needed on every import
    expect(validate(s, null).ackRequired).toEqual([]);
  });
  it('a size column wins over the name', () => {
    const s = normalizeRows([['n', 's', 'p'], ['Saperavi glass', 'bottle', '70'], ['Saperavi glass', '', '15']], { name: 'n', sizeLabel: 's', price: 'p' }, { lang: 'en' });
    expect(s.items.map((i) => i.name)).toEqual(['Saperavi glass']);
  });
});

/* ---------- owner controls that imports must respect ---------- */

const V = 'v_test';
const MAP: ColumnMap = { posId: 'Article', name: 'Product', category: 'Group', subcategory: 'Subgroup', sizeLabel: 'Portion', price: 'Sale price' };
const HEAD = 'Article;Product;Group;Subgroup;Portion;Sale price\n';
const BEER = (extra = '') => HEAD + 'B-401;Erdinger Dunkel;Beverages;Draught Beer;0.3 L;9\nB-401;Erdinger Dunkel;Beverages;Draught Beer;0.5 L;11\nK-101;Khinkali;Dishes;Khinkali;;1,90\n' + extra;

async function runImport(db: ReturnType<typeof makeDb>, blobs: ReturnType<typeof makeBlobs>, text: string) {
  const snapshot = await fileAdapter.fetch({ csv: text, columns: MAP, lang: 'ka' });
  const runId = 'run_' + Math.random().toString(36).slice(2);
  db.raw.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status) VALUES (?, ?, 'import', 'file', 'previewed')`).run(runId, V);
  return applySnapshot(db, blobs, { venueId: V, snapshot, syncRunId: runId, userId: null });
}
const idOf = (db: ReturnType<typeof makeDb>, pos: string) => (db.raw.prepare('SELECT id FROM items WHERE pos_id = ?').get(pos) as { id: string }).id;
const sizes = (db: ReturnType<typeof makeDb>, id: string) => db.raw.prepare(
  'SELECT label, label_override, price_minor, override_minor, source, is_visible FROM item_prices WHERE item_id = ? ORDER BY position').all(id);
const baseEdit = async (db: ReturnType<typeof makeDb>, id: string): Promise<ItemEdit> => {
  const m = await loadAdminMenu(db, V);
  const it = m.items.find((i) => i.id === id)!;
  return { nameOverride: it.name, description: { ka: '', en: '', ru: '' }, names: { ka: '', en: '', ru: '' }, tags: [], availability: 'pos', visible: true };
};
const guestPrices = async (db: ReturnType<typeof makeDb>, name: string) => {
  const m = (await loadPublicMenu(db, 'test'))!;
  const all = (c: (typeof m.sections)[number]): (typeof c.items) => [...c.items, ...c.children.flatMap(all)];
  return m.sections.flatMap(all).find((i) => i.name.ka === name)?.prices.map((p) => `${p.label.en}=${p.minor}`) ?? null;
};

describe('owner controls survive imports', () => {
  let db: ReturnType<typeof makeDb>;
  let blobs: ReturnType<typeof makeBlobs>;
  beforeEach(async () => {
    db = makeDb(); blobs = makeBlobs();
    db.raw.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES (?, 'test', 'Test', 'ka')`).run(V);
    await runImport(db, blobs, BEER());
  });

  it('a POS dish the owner removed stays removed through imports and rollback, and can be put back', async () => {
    const beer = idOf(db, 'B-401');
    const before = (db.raw.prepare('SELECT id FROM snapshots WHERE is_current = 1').get() as { id: string }).id;
    expect(await removeItem(db, V, null, beer)).toBe(true);
    expect(await guestPrices(db, 'Erdinger Dunkel')).toBeNull();

    const r = await runImport(db, blobs, BEER());
    expect(r.diff.keptRemoved.map((k) => k.name)).toEqual(['Erdinger Dunkel']);
    expect(r.diff.changed.map((c) => c.name)).not.toContain('Erdinger Dunkel');
    expect(db.raw.prepare('SELECT is_archived FROM items WHERE id = ?').get(beer)).toEqual({ is_archived: 1 });

    await rollbackTo(db, blobs, { venueId: V, snapshotId: before, userId: null });
    expect(db.raw.prepare('SELECT is_archived FROM items WHERE id = ?').get(beer)).toEqual({ is_archived: 1 });
    expect((await removedItems(db, V, 'ka')).map((i) => i.name)).toEqual(['Erdinger Dunkel']);

    expect(await restoreItem(db, V, null, beer)).toBe(true);
    expect(await guestPrices(db, 'Erdinger Dunkel')).toEqual(['0.3 L=900', '0.5 L=1100']);
    expect(await removedItems(db, V, 'ka')).toEqual([]);
  });

  it('sizes the owner adds, renames or hides on a POS dish are kept by the next import', async () => {
    const beer = idOf(db, 'B-401');
    const m = await loadAdminMenu(db, V);
    const [p03, p05] = m.items.find((i) => i.id === beer)!.prices;
    await saveItem(db, V, 'u', beer, {
      ...(await baseEdit(db, beer)),
      sizes: { [p03!.id]: { label: '', price: null, visible: false }, [p05!.id]: { label: '0.5 L draught', price: 1200, visible: true } },
      newSizes: [{ label: '1 L', minor: 2000 }],
    });
    const khinkali = idOf(db, 'K-101');
    const kp = (await loadAdminMenu(db, V)).items.find((i) => i.id === khinkali)!.prices[0]!;
    await saveItem(db, V, 'u', khinkali, { ...(await baseEdit(db, khinkali)), sizes: { [kp.id]: { label: '1 pc', price: null, visible: true } } });

    const want = ['0.5 L draught=1200', '1 L=2000'];
    expect(await guestPrices(db, 'Erdinger Dunkel')).toEqual(want);
    expect(await guestPrices(db, 'Khinkali')).toEqual(['1 pc=190']);
    const r = await runImport(db, blobs, BEER());
    expect(r.diff.changed).toEqual([]);
    expect(await guestPrices(db, 'Erdinger Dunkel')).toEqual(want);
    expect(await guestPrices(db, 'Khinkali')).toEqual(['1 pc=190']);
    expect(sizes(db, beer)).toEqual([
      { label: '0.3 L', label_override: null, price_minor: 900, override_minor: null, source: 'pos', is_visible: 0 },
      { label: '0.5 L', label_override: '0.5 L draught', price_minor: 1100, override_minor: 1200, source: 'pos', is_visible: 1 },
      { label: '1 L', label_override: null, price_minor: 2000, override_minor: null, source: 'admin', is_visible: 1 },
    ]);

    // the POS starts selling 1 L too: it takes the owner's size over, and the owner's price stays as an override
    await runImport(db, blobs, BEER('B-401;Erdinger Dunkel;Beverages;Draught Beer;1 L;22\n'));
    expect(sizes(db, beer)[2]).toEqual({ label: '1 L', label_override: null, price_minor: 2200, override_minor: 2000, source: 'pos', is_visible: 1 });
    expect(sizes(db, beer)).toHaveLength(3);
    expect(await guestPrices(db, 'Erdinger Dunkel')).toEqual(want);
  });

  it('a rollback keeps the owner’s sizes and settings', async () => {
    const beer = idOf(db, 'B-401');
    const snap = (db.raw.prepare('SELECT id FROM snapshots WHERE is_current = 1').get() as { id: string }).id;
    const [p03] = (await loadAdminMenu(db, V)).items.find((i) => i.id === beer)!.prices;
    await saveItem(db, V, 'u', beer, { ...(await baseEdit(db, beer)), sizes: { [p03!.id]: { label: 'small', price: 850, visible: true } }, newSizes: [{ label: '3 L', minor: 6000 }] });
    await runImport(db, blobs, HEAD + 'B-401;Erdinger Dunkel;Beverages;Draught Beer;0.3 L;10\nK-101;Khinkali;Dishes;Khinkali;;1,90\n');
    await rollbackTo(db, blobs, { venueId: V, snapshotId: snap, userId: null });
    expect(await guestPrices(db, 'Erdinger Dunkel')).toEqual(['Small=850', '0.5 L=1100', '3 L=6000']);
  });

  it('a dish needs at least one size left, and a size label once', async () => {
    const id = await createManualItem(db, V, null, { categoryId: (db.raw.prepare('SELECT id FROM categories LIMIT 1').get() as { id: string }).id, name: 'Lemonade', description: '', prices: [{ label: 'glass 250 ml', minor: 500 }] });
    const p = (await loadAdminMenu(db, V)).items.find((i) => i.id === id)!.prices[0]!;
    expect(p.source).toBe('admin');
    await expect(saveItem(db, V, 'u', id, { ...(await baseEdit(db, id)), sizes: { [p.id]: { label: 'glass 250 ml', price: null, visible: true } } })).rejects.toThrow('price_required');
    await expect(saveItem(db, V, 'u', id, { ...(await baseEdit(db, id)), newSizes: [{ label: 'Glass 250 ml', minor: 1 }] })).rejects.toThrow('size_exists');
    await saveItem(db, V, 'u', id, { ...(await baseEdit(db, id)), sizes: { [p.id]: { label: 'glass 250 ml', price: 550, visible: true } }, newSizes: [{ label: 'jug 1 L', minor: 1800 }] });
    expect(await guestPrices(db, 'Lemonade')).toEqual(['Glass 250 ml=550', 'Jug 1 L=1800']);
  });
});

describe('wine sizes as the restaurant writes them', () => {
  it('reads glass 150 ml and bottle 750 ml in every language', () => {
    expect(labelTexts('glass 150 ml')).toEqual({ ka: 'ჭიქა 150 მლ', en: 'Glass 150 ml', ru: 'Бокал 150 мл' });
    expect(labelTexts('bottle 750 ml')).toEqual({ ka: 'ბოთლი 750 მლ', en: 'Bottle 750 ml', ru: 'Бутылка 750 мл' });
    // the wine card itself reads just glass / bottle (Giorgi, 2026-12-03)
    expect(SIZE_PRESETS.find((g) => g.id === 'wine')!.sets[0]!.labels).toEqual(['glass', 'bottle']);
    expect(labelTexts('glass')).toEqual({ ka: 'ჭიქა', en: 'Glass', ru: 'Бокал' });
    expect(labelTexts('bottle')).toEqual({ ka: 'ბოთლი', en: 'Bottle', ru: 'Бутылка' });
  });
  it('the 0004 migration rewrites only Erdinger’s old seed labels', () => {
    const db = makeDb();
    const r = db.raw;
    r.exec(`INSERT INTO venues (id, slug, name) VALUES ('v_e', 'erdinger-batumi', 'E'), ('v_o', 'other', 'O');
      INSERT INTO categories (id, venue_id) VALUES ('c_e', 'v_e'), ('c_o', 'v_o');
      INSERT INTO items (id, venue_id, category_id) VALUES ('i_e', 'v_e', 'c_e'), ('i_o', 'v_o', 'c_o');
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, position, label_override) VALUES
        ('p1', 'i_e', 'v_e', '0.15 ml', 1000, 0, NULL), ('p2', 'i_e', 'v_e', '0.75 L', 4500, 1, NULL),
        ('p3', 'i_e', 'v_e', 'bottle 0.75 ml', 8500, 2, 'my label'), ('p4', 'i_e', 'v_e', 'glass 0.05 ml', 300, 3, NULL),
        ('p5', 'i_o', 'v_o', '0.75 L', 4500, 0, NULL);`);
    r.exec(readFileSync(join(import.meta.dirname, '../../migrations/0004_erdinger_wine_sizes.sql'), 'utf8'));
    expect(r.prepare('SELECT id, label, label_override FROM item_prices ORDER BY id').all()).toEqual([
      { id: 'p1', label: 'glass 150 ml', label_override: null },
      { id: 'p2', label: 'bottle 750 ml', label_override: null },
      { id: 'p3', label: 'bottle 750 ml', label_override: 'my label' },
      { id: 'p4', label: 'glass 50 ml', label_override: null },
      { id: 'p5', label: '0.75 L', label_override: null },
    ]);
  });
  it('the 0007 migration shows Erdinger’s wine as glass / bottle without the volume, keeping the POS label', () => {
    const db = makeDb();
    const r = db.raw;
    r.exec(`INSERT INTO venues (id, slug, name) VALUES ('v_e', 'erdinger-batumi', 'E'), ('v_o', 'other', 'O');
      INSERT INTO categories (id, venue_id) VALUES ('c_e', 'v_e'), ('c_o', 'v_o');
      INSERT INTO items (id, venue_id, category_id) VALUES ('i_e', 'v_e', 'c_e'), ('i_o', 'v_o', 'c_o');
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, position, label_override) VALUES
        ('p1', 'i_e', 'v_e', 'glass 150 ml', 1700, 0, NULL), ('p2', 'i_e', 'v_e', 'bottle 750 ml', 8000, 1, NULL),
        ('p3', 'i_e', 'v_e', 'bottle 750 ml', 8500, 2, 'my label'), ('p4', 'i_e', 'v_e', 'glass 50 ml', 300, 3, NULL),
        ('p5', 'i_o', 'v_o', 'glass 150 ml', 1500, 0, NULL);`);
    r.exec(readFileSync(join(import.meta.dirname, '../../migrations/0007_wine_sizes_without_volume.sql'), 'utf8'));
    expect(r.prepare('SELECT id, label, label_override FROM item_prices ORDER BY id').all()).toEqual([
      { id: 'p1', label: 'glass 150 ml', label_override: 'glass' },
      { id: 'p2', label: 'bottle 750 ml', label_override: 'bottle' },
      { id: 'p3', label: 'bottle 750 ml', label_override: 'my label' },
      { id: 'p4', label: 'glass 50 ml', label_override: null },
      { id: 'p5', label: 'glass 150 ml', label_override: null },
    ]);
  });
});
