import type { APIRoute } from 'astro';
import { ctx, json } from '../../../../lib/http/admin';
import { parseCsv } from '../../../../lib/csv';
import { guessColumns, headerSignature, trimToHeader } from '../../../../lib/import/normalize';
import { fileAdapter } from '../../../../lib/import/adapters/file';
import { loadState } from '../../../../lib/import/apply';
import { validate } from '../../../../lib/import/validate';
import { diffMenu } from '../../../../lib/import/diff';
import { adoptSizesFromNames, suggestPairs } from '../../../../lib/import/reconcile';
import { MAPPABLE_FIELDS, type ColumnMap, type ImportProfileConfig } from '../../../../lib/import/types';
import { newId } from '../../../../lib/ids';
import { LANGS } from '../../../../lib/db/menu';
import { safeJson } from '../../../../lib/db/menu';

const MAX_CSV = 5 * 1024 * 1024;

/**
 * Step 1 (no columns): read the header and suggest a mapping, pre-filled from the saved profile for this export.
 * Step 2 (columns): normalise, validate and diff. Nothing is written to the menu; the preview is kept in R2 for Apply.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const body = await request.json().catch(() => null) as { csv?: string; fileName?: string; columns?: ColumnMap; lang?: string; posName?: string } | null;
  if (!body?.csv || typeof body.csv !== 'string') return json({ error: 'no_file' }, 400);
  if (body.csv.length > MAX_CSV) return json({ error: 'file_too_large' }, 413);
  const table = trimToHeader(parseCsv(body.csv));
  const header = (table[0] ?? []).map((h) => h.trim());
  if (!header.filter(Boolean).length) return json({ error: 'empty_file' }, 400);
  const sig = headerSignature(header);
  const venue = await db.prepare('SELECT default_lang FROM venues WHERE id = ?').bind(venueId).first<{ default_lang: string }>();
  const profiles = (await db.prepare('SELECT pos_name, column_map_json FROM import_profiles WHERE venue_id = ? ORDER BY updated_at DESC').bind(venueId).all<{ pos_name: string; column_map_json: string }>()).results
    .map((p) => ({ posName: p.pos_name, cfg: safeJson<ImportProfileConfig | null>(p.column_map_json, null) }))
    .filter((p): p is { posName: string; cfg: ImportProfileConfig } => !!p.cfg);

  if (!body.columns) {
    const match = profiles.find((p) => p.cfg.headerSignature === sig);
    const columns = match ? match.cfg.columns : guessColumns(header);
    return json({
      stage: 'map', header, sample: table.slice(1, 6), rows: Math.max(0, table.length - 1),
      columns, lang: match?.cfg.lang ?? venue?.default_lang ?? 'ka', posName: match?.posName ?? profiles[0]?.posName ?? 'POS export',
      profileMatched: !!match, fields: MAPPABLE_FIELDS,
    });
  }

  // keep only real header names
  const columns: ColumnMap = {};
  for (const f of MAPPABLE_FIELDS) { const h = body.columns[f]; if (h && header.includes(h)) columns[f] = h; }
  if (!columns.name || !columns.price) return json({ error: 'map_name_and_price' }, 400);
  const lang = (LANGS as readonly string[]).includes(body.lang ?? '') ? body.lang! : venue?.default_lang ?? 'ka';
  const posName = (body.posName ?? 'POS export').trim().slice(0, 60) || 'POS export';

  const state = await loadState(db, venueId);
  const { snapshot, adopted } = adoptSizesFromNames(await fileAdapter.fetch({ csv: body.csv, columns, lang }), state);
  const validation = validate(snapshot, state);
  const diff = diffMenu(snapshot, state);
  const pairs = suggestPairs(diff, state);
  const runId = newId('run_');
  const previewKey = `imports/${venueId}/${runId}.json`;
  await media.put(previewKey, JSON.stringify(snapshot), { httpMetadata: { contentType: 'application/json' } });
  const cfg: ImportProfileConfig = { columns, lang, headerSignature: sig };
  const summary = { added: diff.added.length, changed: diff.changed.length, unchanged: diff.unchanged, missing: diff.missing.length, archive: diff.missing.filter((m) => m.willArchive).length, photosKept: diff.photosKept, errors: validation.errors.length, warnings: validation.warnings.map((w) => w.code) };
  await db.batch([
    db.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status, file_name, preview_key, summary_json, created_by) VALUES (?, ?, 'import', 'file', 'previewed', ?, ?, ?, ?)`)
      .bind(runId, venueId, (body.fileName ?? '').slice(0, 120), previewKey, JSON.stringify(summary), userId),
    db.prepare(`INSERT INTO import_profiles (id, venue_id, pos_name, column_map_json, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(venue_id, pos_name) DO UPDATE SET column_map_json = excluded.column_map_json, updated_at = excluded.updated_at`)
      .bind(newId('ip_'), venueId, posName, JSON.stringify(cfg), new Date().toISOString()),
  ]);
  return json({
    stage: 'preview', runId, rows: snapshot.rowCount, items: snapshot.items.length, stableIds: snapshot.stableIds,
    errors: validation.errors, warnings: validation.warnings, ackRequired: validation.ackRequired,
    diff: { added: diff.added, changed: diff.changed, unchanged: diff.unchanged, missing: diff.missing, photosKept: diff.photosKept },
    photoUrls: snapshot.items.filter((i) => i.photoUrl).length,
    adopted, pairs,
  });
};
