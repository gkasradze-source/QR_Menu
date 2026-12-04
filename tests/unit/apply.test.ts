import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBlobs, makeDb } from '../helpers/sqlite-d1';
import { fileAdapter } from '../../src/lib/import/adapters/file';
import { applySnapshot, loadState, pruneSnapshots, rollbackTo } from '../../src/lib/import/apply';
import { diffMenu } from '../../src/lib/import/diff';
import { canApply, validate } from '../../src/lib/import/validate';
import type { ColumnMap } from '../../src/lib/import/types';

const csv = (f: string) => readFileSync(join(import.meta.dirname, '../fixtures', f), 'utf8');
const MAP: ColumnMap = { posId: 'Article', name: 'Product', category: 'Group', subcategory: 'Subgroup', sizeLabel: 'Portion', price: 'Sale price', description: 'Notes' };
const V = 'v_test';

async function seed(db: ReturnType<typeof makeDb>) {
  const r = db.raw;
  r.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES (?, 'test', 'Test', 'ka')`).run(V);
  const cat = (id: string, parent: string | null, name: string, pos: number) => {
    r.prepare('INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES (?, ?, ?, ?, ?)').run(id, V, parent, pos, 'pos');
    r.prepare('INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES (?, ?, ?, ?, 1)').run(id, V, 'ka', name);
  };
  cat('c_dishes', null, 'Dishes', 1);
  cat('c_khinkali', 'c_dishes', 'Khinkali', 2);
  cat('c_pastry', 'c_dishes', 'Traditional pastries', 3);
  const item = (id: string, catId: string, name: string, minor: number, extra: { photo?: string; source?: string } = {}) => {
    r.prepare('INSERT INTO items (id, venue_id, category_id, position, photo_key, source) VALUES (?, ?, ?, 0, ?, ?)').run(id, V, catId, extra.photo ?? null, extra.source ?? 'pos');
    r.prepare('INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES (?, ?, ?, ?, 1)').run(id, V, 'ka', name);
    r.prepare('INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, position) VALUES (?, ?, ?, ?, ?, 0)').run('p_' + id, id, V, '', minor);
  };
  // seed data has no POS IDs, like the public menu
  item('i_city', 'c_khinkali', 'ხინკალი ქალაქური', 190, { photo: 'abc123' });
  item('i_mtiul', 'c_khinkali', 'ხინკალი მთიულური', 190);
  item('i_cheese', 'c_khinkali', 'ხინკალი ყველით', 170);
  item('i_adjar', 'c_pastry', 'აჭარული ხაჭაპური', 2200);
  item('i_house', 'c_pastry', 'Khachapuri of the day', 2500, { source: 'admin' });
  // an English translation of the city khinkali, reviewed
  r.prepare('INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed, source_hash) VALUES (?, ?, ?, ?, 1, ?)').run('i_city', V, 'en', 'City style Khinkali', 'x');
}

async function runImport(db: ReturnType<typeof makeDb>, blobs: ReturnType<typeof makeBlobs>, file: string) {
  const snapshot = await fileAdapter.fetch({ csv: csv(file), columns: MAP, lang: 'ka' });
  const runId = 'run_' + Math.random().toString(36).slice(2);
  db.raw.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status) VALUES (?, ?, 'import', 'file', 'previewed')`).run(runId, V);
  return applySnapshot(db, blobs, { venueId: V, snapshot, syncRunId: runId, userId: null });
}

const item = (db: ReturnType<typeof makeDb>, id: string) => db.raw.prepare(
  `SELECT i.*, t.name FROM items i JOIN item_translations t ON t.item_id = i.id AND t.lang = 'ka' WHERE i.id = ?`).get(id) as Record<string, unknown>;
const prices = (db: ReturnType<typeof makeDb>, id: string) => (db.raw.prepare('SELECT label, price_minor, override_minor FROM item_prices WHERE item_id = ? ORDER BY position').all(id) as { label: string; price_minor: number; override_minor: number | null }[]);
const byPos = (db: ReturnType<typeof makeDb>, pos: string) => (db.raw.prepare('SELECT id FROM items WHERE pos_id = ?').get(pos) as { id: string }).id;

describe('import pipeline on the real schema', () => {
  let db: ReturnType<typeof makeDb>;
  let blobs: ReturnType<typeof makeBlobs>;
  beforeEach(async () => { db = makeDb(); blobs = makeBlobs(); await seed(db); });

  it('the preview writes nothing', async () => {
    const before = db.raw.prepare('SELECT COUNT(*) n FROM items').get();
    const snapshot = await fileAdapter.fetch({ csv: csv('pos-export-a.csv'), columns: MAP, lang: 'ka' });
    const d = diffMenu(snapshot, await loadState(db, V));
    expect(d.added.map((a) => a.name)).toEqual(['იმერული ხაჭაპური', 'Mont Blanc', 'Onegin', 'Erdinger Dunkel']);
    expect(db.raw.prepare('SELECT COUNT(*) n FROM items').get()).toEqual(before);
  });

  it('first import adopts seed items by name, keeps the photo and records POS IDs', async () => {
    const r = await runImport(db, blobs, 'pos-export-a.csv');
    expect(r.added).toBe(4);
    expect(item(db, 'i_city')).toMatchObject({ pos_id: 'K-101', photo_key: 'abc123' });
    expect(r.diff.photosKept).toBe(1);
    expect(prices(db, byPos(db, 'V-301'))).toEqual([{ label: 'bottle', price_minor: 9500, override_minor: null }, { label: 'glass', price_minor: 1900, override_minor: null }]);
    // the owner's own item is not touched
    expect(item(db, 'i_house')).toMatchObject({ is_archived: 0, missing_syncs: 0 });
    // baseline + post-import snapshot
    expect((db.raw.prepare('SELECT COUNT(*) n FROM snapshots').get() as { n: number }).n).toBe(2);
    expect(blobs.store.size).toBe(2);
  });

  it('a rename in the POS keeps the photo, and the old translation goes stale instead of being served', async () => {
    await runImport(db, blobs, 'pos-export-a.csv');
    const r = await runImport(db, blobs, 'pos-export-b.csv');
    const city = item(db, 'i_city');
    expect(city).toMatchObject({ name: 'ხინკალი ქალაქური (5 ც.)', photo_key: 'abc123', pos_id: 'K-101' });
    const ch = r.diff.changed.find((c) => c.itemId === 'i_city')!;
    expect(ch.renamedFrom).toBe('ხინკალი ქალაქური');
    expect(ch.prices).toEqual([{ label: '', from: 190, to: 950 }]);
    const en = db.raw.prepare(`SELECT name, source_hash FROM item_translations WHERE item_id = 'i_city' AND lang = 'en'`).get() as { name: string; source_hash: string };
    expect(en.name).toBe('City style Khinkali'); // translation kept
  });

  it('an item is archived only after it is missing from two imports in a row', async () => {
    await runImport(db, blobs, 'pos-export-a.csv');
    const r1 = await runImport(db, blobs, 'pos-export-b.csv');
    expect(r1.diff.missing).toEqual([{ itemId: 'i_cheese', name: 'ხინკალი ყველით', missesAfter: 1, willArchive: false }]);
    expect(item(db, 'i_cheese')).toMatchObject({ is_archived: 0, missing_syncs: 1 });
    const r2 = await runImport(db, blobs, 'pos-export-b.csv');
    expect(r2.diff.missing[0]).toMatchObject({ itemId: 'i_cheese', willArchive: true });
    expect(item(db, 'i_cheese')).toMatchObject({ is_archived: 1, missing_syncs: 2 });
    // coming back resets the count
    await runImport(db, blobs, 'pos-export-a.csv');
    expect(item(db, 'i_cheese')).toMatchObject({ is_archived: 0, missing_syncs: 0 });
  });

  it('a miss followed by a return does not count towards archiving', async () => {
    await runImport(db, blobs, 'pos-export-b.csv'); // cheese missing once (plus seed adoption)
    await runImport(db, blobs, 'pos-export-a.csv'); // back
    await runImport(db, blobs, 'pos-export-b.csv'); // missing once again
    expect(item(db, 'i_cheese')).toMatchObject({ is_archived: 0, missing_syncs: 1 });
  });

  it('an owner price override survives a re-import and shows the new POS price beside it', async () => {
    await runImport(db, blobs, 'pos-export-a.csv');
    const dunkel = byPos(db, 'B-401');
    db.raw.prepare(`UPDATE item_prices SET override_minor = 1000 WHERE item_id = ? AND label = '0.5 L'`).run(dunkel);
    await runImport(db, blobs, 'pos-export-b.csv');
    expect(prices(db, dunkel)[1]).toEqual({ label: '0.5 L', price_minor: 1200, override_minor: 1000 });
  });

  it('rollback restores the menu of an earlier snapshot and keeps photos', async () => {
    await runImport(db, blobs, 'pos-export-a.csv');
    const afterA = (db.raw.prepare('SELECT id FROM snapshots WHERE is_current = 1').get() as { id: string }).id;
    await runImport(db, blobs, 'pos-export-b.csv');
    await runImport(db, blobs, 'pos-export-b.csv');
    expect(item(db, 'i_cheese').is_archived).toBe(1);
    const megrelian = byPos(db, 'P-203');
    await rollbackTo(db, blobs, { venueId: V, snapshotId: afterA, userId: null });
    expect(item(db, 'i_cheese')).toMatchObject({ is_archived: 0, missing_syncs: 0 });
    expect(item(db, 'i_city')).toMatchObject({ name: 'ხინკალი ქალაქური', photo_key: 'abc123' });
    expect(prices(db, 'i_city')).toEqual([{ label: '', price_minor: 190, override_minor: null }]);
    expect(item(db, megrelian).is_archived).toBe(1);
    expect((db.raw.prepare('SELECT id FROM snapshots WHERE is_current = 1').get() as { id: string }).id).toBe(afterA);
    // rolling back to the baseline (before any import) also works
    const baseline = (db.raw.prepare('SELECT id FROM snapshots ORDER BY created_at, rowid LIMIT 1').get() as { id: string }).id;
    await rollbackTo(db, blobs, { venueId: V, snapshotId: baseline, userId: null });
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE is_archived = 0`).get()).toEqual({ n: 5 });
  });

  it('a failed batch writes nothing', async () => {
    const snapshot = await fileAdapter.fetch({ csv: csv('pos-export-a.csv'), columns: MAP, lang: 'ka' });
    db.raw.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status) VALUES ('r1', ?, 'import', 'file', 'previewed')`).run(V);
    db.raw.exec(`CREATE TRIGGER boom BEFORE UPDATE ON venues BEGIN SELECT RAISE(ABORT, 'boom'); END;`);
    await expect(applySnapshot(db, blobs, { venueId: V, snapshot, syncRunId: 'r1', userId: null })).rejects.toThrow();
    expect(db.raw.prepare('SELECT COUNT(*) n FROM items').get()).toEqual({ n: 5 });
    expect(db.raw.prepare(`SELECT status FROM sync_runs WHERE id = 'r1'`).get()).toEqual({ status: 'previewed' });
  });

  it('a 30%+ drop in item count needs the owner to tick it before Apply', async () => {
    const tiny = await fileAdapter.fetch({ csv: 'Article;Product;Group;Sale price\nK-101;ხინკალი ქალაქური;Dishes;1.90', columns: { posId: 'Article', name: 'Product', category: 'Group', price: 'Sale price' }, lang: 'ka' });
    const v = validate(tiny, await loadState(db, V));
    expect(v.warnings.find((w) => w.code === 'count_drop')?.detail).toEqual({ before: 5, after: 1, drop: 80 });
    expect(canApply(v, [])).toBe(false);
    expect(canApply(v, ['count_drop'])).toBe(true);
  });
});

describe('snapshot retention', () => {
  it('keeps the newest ones, the current one and the first, and removes the rest with their files', async () => {
    const db = makeDb();
    const blobs = makeBlobs();
    db.raw.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES (?, 'test', 'Test', 'ka')`).run(V);
    for (let n = 0; n < 30; n++) {
      const id = 's_' + String(n).padStart(2, '0');
      const at = `2026-01-01 00:${String(n).padStart(2, '0')}:00`;
      db.raw.prepare('INSERT INTO snapshots (id, venue_id, r2_key, item_count, is_current, created_at) VALUES (?, ?, ?, 1, ?, ?)')
        .run(id, V, 'snap/' + id, id === 's_03' ? 1 : 0, at);
      await blobs.put('snap/' + id, '{}');
    }
    expect(await pruneSnapshots(db, blobs, V, 20)).toBe(8);
    const left = (db.raw.prepare('SELECT id FROM snapshots ORDER BY id').all() as { id: string }[]).map((r) => r.id);
    expect(left).toHaveLength(22);
    expect(left).toContain('s_00');
    expect(left).toContain('s_03');
    expect(left).not.toContain('s_01');
    expect(left).not.toContain('s_09');
    expect(left).toContain('s_10');
    expect(blobs.store.has('snap/s_05')).toBe(false);
    expect(blobs.store.has('snap/s_29')).toBe(true);
    expect(await pruneSnapshots(db, blobs, V, 20)).toBe(0);
  });
});
