import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBlobs, makeDb } from '../helpers/sqlite-d1';
import { fileAdapter } from '../../src/lib/import/adapters/file';
import { applySnapshot, rollbackTo } from '../../src/lib/import/apply';
import { archiveManualItem, createManualItem, georgiaDay, scanOverview, setManualPrices } from '../../src/lib/db/admin';
import type { ColumnMap } from '../../src/lib/import/types';

const csv = (f: string) => readFileSync(join(import.meta.dirname, '../fixtures', f), 'utf8');
const MAP: ColumnMap = { posId: 'Article', name: 'Product', category: 'Group', subcategory: 'Subgroup', sizeLabel: 'Portion', price: 'Sale price', description: 'Notes' };
const V = 'v_test';

function seed(db: ReturnType<typeof makeDb>) {
  const r = db.raw;
  r.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES (?, 'test', 'Test', 'ka')`).run(V);
  r.prepare(`INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES ('c_dishes', ?, NULL, 1, 'pos')`).run(V);
  r.prepare(`INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('c_dishes', ?, 'ka', 'Dishes', 1)`).run(V);
  r.prepare(`INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES ('c_khinkali', ?, 'c_dishes', 2, 'pos')`).run(V);
  r.prepare(`INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('c_khinkali', ?, 'ka', 'Khinkali', 1)`).run(V);
}

async function runImport(db: ReturnType<typeof makeDb>, blobs: ReturnType<typeof makeBlobs>, file: string) {
  const snapshot = await fileAdapter.fetch({ csv: csv(file), columns: MAP, lang: 'ka' });
  const runId = 'run_' + Math.random().toString(36).slice(2);
  db.raw.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status) VALUES (?, ?, 'import', 'file', 'previewed')`).run(runId, V);
  return applySnapshot(db, blobs, { venueId: V, snapshot, syncRunId: runId, userId: null });
}
const row = (db: ReturnType<typeof makeDb>, id: string) => db.raw.prepare(
  `SELECT i.source, i.is_archived, i.missing_syncs, i.pos_id, i.category_id, t.name FROM items i JOIN item_translations t ON t.item_id = i.id AND t.lang = 'ka' WHERE i.id = ?`).get(id) as Record<string, unknown>;
const prices = (db: ReturnType<typeof makeDb>, id: string) => db.raw.prepare('SELECT label, price_minor, override_minor FROM item_prices WHERE item_id = ? ORDER BY position').all(id);

describe('dishes added by hand', () => {
  let db: ReturnType<typeof makeDb>;
  let blobs: ReturnType<typeof makeBlobs>;
  beforeEach(() => { db = makeDb(); blobs = makeBlobs(); seed(db); });

  it('are created as manual, with their own prices, in the main language', async () => {
    const id = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: '  Khinkali of the day ', description: 'Ask the waiter', prices: [{ label: '', minor: 250 }] });
    expect(row(db, id)).toMatchObject({ source: 'admin', is_archived: 0, pos_id: null, name: 'Khinkali of the day' });
    expect(prices(db, id)).toEqual([{ label: '', price_minor: 250, override_minor: null }]);
    expect(db.raw.prepare(`SELECT action FROM audit_log WHERE entity_id = ?`).get(id)).toEqual({ action: 'item.create' });
  });

  it('refuse a missing name, a missing price or another venue’s category', async () => {
    await expect(createManualItem(db, V, null, { categoryId: 'c_khinkali', name: ' ', description: '', prices: [{ label: '', minor: 100 }] })).rejects.toThrow('name_required');
    await expect(createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'X', description: '', prices: [] })).rejects.toThrow('price_required');
    await expect(createManualItem(db, 'v_other', null, { categoryId: 'c_khinkali', name: 'X', description: '', prices: [{ label: '', minor: 1 }] })).rejects.toThrow('category_not_found');
  });

  it('survive two imports that do not contain them, and are never counted as missing', async () => {
    const id = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'Khinkali of the day', description: '', prices: [{ label: '', minor: 250 }] });
    const r1 = await runImport(db, blobs, 'pos-export-a.csv');
    const r2 = await runImport(db, blobs, 'pos-export-b.csv');
    const r3 = await runImport(db, blobs, 'pos-export-b.csv');
    for (const r of [r1, r2, r3]) expect(r.diff.missing.map((m) => m.itemId)).not.toContain(id);
    expect(row(db, id)).toMatchObject({ source: 'admin', is_archived: 0, missing_syncs: 0, category_id: 'c_khinkali' });
    expect(prices(db, id)).toEqual([{ label: '', price_minor: 250, override_minor: null }]);
  });

  it('are not adopted by an import that has a dish with the same name; the POS dish is added beside it', async () => {
    const id = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'ხინკალი ქალაქური', description: '', prices: [{ label: '', minor: 999 }] });
    const r = await runImport(db, blobs, 'pos-export-a.csv');
    expect(Object.values(r.diff.matches)).not.toContain(id);
    expect(r.diff.added.map((a) => a.name)).toContain('ხინკალი ქალაქური');
    expect(row(db, id)).toMatchObject({ source: 'admin', pos_id: null });
    expect(prices(db, id)).toEqual([{ label: '', price_minor: 999, override_minor: null }]);
  });

  it('an older admin row that already carries a POS ID still matches its POS dish (no duplicate)', async () => {
    await runImport(db, blobs, 'pos-export-a.csv');
    const id = (db.raw.prepare(`SELECT id FROM items WHERE pos_id = 'K-101'`).get() as { id: string }).id;
    db.raw.prepare(`UPDATE items SET source = 'admin' WHERE id = ?`).run(id);
    const r = await runImport(db, blobs, 'pos-export-a.csv');
    expect(Object.values(r.diff.matches)).toContain(id);
    expect((db.raw.prepare(`SELECT COUNT(*) n FROM items WHERE pos_id = 'K-101' OR id = ?`).get(id) as { n: number }).n).toBe(1);
  });

  it('are left alone by a rollback, whether added before or after the snapshot', async () => {
    const before = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'Before', description: '', prices: [{ label: '', minor: 100 }] });
    await runImport(db, blobs, 'pos-export-a.csv');
    const snap = (db.raw.prepare('SELECT id FROM snapshots WHERE is_current = 1').get() as { id: string }).id;
    await setManualPrices(db, V, before, [{ label: '', minor: 150 }]);
    const after = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'After', description: '', prices: [{ label: '', minor: 200 }] });
    await runImport(db, blobs, 'pos-export-b.csv');
    await rollbackTo(db, blobs, { venueId: V, snapshotId: snap, userId: null });
    expect(prices(db, before)).toEqual([{ label: '', price_minor: 150, override_minor: null }]);
    expect(row(db, after)).toMatchObject({ is_archived: 0 });
  });

  it('can be removed by the owner (archived), and only manual dishes can', async () => {
    const id = await createManualItem(db, V, null, { categoryId: 'c_khinkali', name: 'Gone soon', description: '', prices: [{ label: '', minor: 100 }] });
    await runImport(db, blobs, 'pos-export-a.csv');
    const pos = (db.raw.prepare(`SELECT id FROM items WHERE source = 'pos' LIMIT 1`).get() as { id: string }).id;
    expect(await archiveManualItem(db, V, null, pos)).toBe(false);
    expect(await archiveManualItem(db, V, null, id)).toBe(true);
    expect(row(db, id)).toMatchObject({ is_archived: 1 });
    await expect(setManualPrices(db, V, pos, [{ label: '', minor: 1 }])).rejects.toThrow('not_manual');
  });
});

describe('scan overview', () => {
  it('fills every day of the window, compares with the window before, and splits by language and table', async () => {
    const db = makeDb(); seed(db);
    const now = new Date('2026-12-02T10:00:00Z');
    db.raw.prepare(`INSERT INTO tables (id, venue_id, label, short_code) VALUES ('t1', ?, 'Table 1', 'aaaaaaa'), ('t0', ?, '', 'bbbbbbb')`).run(V, V);
    const ins = db.raw.prepare('INSERT INTO scan_events (venue_id, table_id, lang, day) VALUES (?, ?, ?, ?)');
    ins.run(V, 't1', 'en', '2026-12-02'); ins.run(V, 't1', 'ru', '2026-12-02'); ins.run(V, 't0', 'en', '2026-11-25');
    ins.run(V, 't0', 'ka', '2026-11-10'); // previous window
    ins.run('v_other', 't1', 'en', '2026-12-02'); // another venue
    const s = await scanOverview(db, V, 14, now);
    expect(s.days).toHaveLength(14);
    expect(s.days[13]).toEqual({ day: '2026-12-02', n: 2 });
    expect(s.days[0]!.day).toBe('2026-11-19');
    expect(s.total).toBe(3);
    expect(s.previousTotal).toBe(1);
    expect(s.byLang).toEqual([{ lang: 'en', n: 2 }, { lang: 'ru', n: 1 }]);
    expect(s.byTable).toEqual([{ label: 'Table 1', n: 2 }, { label: '', n: 1 }]);
  });
  it('uses the Georgian day (UTC+4)', () => {
    expect(georgiaDay(new Date('2026-12-01T21:00:00Z'))).toBe('2026-12-02');
  });
});
