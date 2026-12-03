import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeBlobs, makeDb } from '../helpers/sqlite-d1';
import { POS_FORMATS } from '../helpers/pos-formats';
import { toCsv, parseCsv } from '../../src/lib/csv';
import { guessColumns, trimToHeader } from '../../src/lib/import/normalize';
import { fileAdapter } from '../../src/lib/import/adapters/file';
import { applySnapshot, loadState } from '../../src/lib/import/apply';
import { adoptSizesFromNames } from '../../src/lib/import/reconcile';
import { diffMenu } from '../../src/lib/import/diff';
import { validate } from '../../src/lib/import/validate';
import type { MenuState } from '../../src/lib/import/state';

/** The live Erdinger menu, re-exported in the shape of each POS sold in Georgia, must import as "nothing new". */
describe('POS-shaped exports of the real Erdinger menu', () => {
  let db: ReturnType<typeof makeDb>;
  let state: MenuState;
  let venueId: string;
  beforeAll(async () => {
    if (!existsSync('seed/seed.sql')) execFileSync(process.execPath, ['scripts/build-seed.mjs']); // generated, not committed
    db = makeDb();
    db.raw.exec(readFileSync('seed/seed.sql', 'utf8'));
    venueId = (db.raw.prepare(`SELECT id FROM venues WHERE slug = 'erdinger-batumi'`).get() as { id: string }).id;
    state = await loadState(db, venueId);
  });

  for (const [name, make] of Object.entries(POS_FORMATS)) {
    it(`${name}: columns are recognised and no dish is new or missing`, async () => {
      const csv = toCsv(make(state));
      if (process.env.WRITE_POS_SAMPLES) { mkdirSync('e2e/fixtures/pos-samples', { recursive: true }); writeFileSync(`e2e/fixtures/pos-samples/${name}.csv`, csv); }
      const table = trimToHeader(parseCsv(csv));
      const columns = guessColumns(table[0]!);
      expect(columns.name, 'name column').toBeTruthy();
      expect(columns.price, 'price column').toBeTruthy();
      const { snapshot } = adoptSizesFromNames(await fileAdapter.fetch({ csv, columns, lang: 'ka' }), state);
      const v = validate(snapshot, state);
      expect(v.errors.map((e) => e.message)).toEqual([]);
      const d = diffMenu(snapshot, state);
      expect(d.added.map((a) => `${a.name} [${a.prices.map((p) => p.label).join(', ')}]`)).toEqual([]);
      expect(d.missing.map((m) => m.name)).toEqual([]);
      expect(d.changed.filter((c) => c.prices.some((p) => p.from !== p.to)).map((c) => c.name)).toEqual([]);
      expect(d.changed.filter((c) => c.movedTo).map((c) => `${c.name} -> ${c.movedTo!.join(' › ')}`)).toEqual([]);

      // applying it on a copy of the menu adds no dish and no category, and every dish keeps its place
      const copy = makeDb();
      copy.raw.exec(readFileSync('seed/seed.sql', 'utf8'));
      const count = (sql: string) => (copy.raw.prepare(sql).get() as { n: number }).n;
      const before = { items: count(`SELECT COUNT(*) n FROM items WHERE is_archived = 0`), cats: count('SELECT COUNT(*) n FROM categories'), place: copy.raw.prepare('SELECT id, category_id FROM items ORDER BY id').all() };
      await applySnapshot(copy, makeBlobs() as never, { venueId, snapshot, syncRunId: 'r1', userId: null });
      expect(count(`SELECT COUNT(*) n FROM items WHERE is_archived = 0`)).toBe(before.items);
      expect(count('SELECT COUNT(*) n FROM categories')).toBe(before.cats);
      expect(copy.raw.prepare('SELECT id, category_id FROM items ORDER BY id').all()).toEqual(before.place);
    });
  }
});
