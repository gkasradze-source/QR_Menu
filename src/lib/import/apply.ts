import { newId } from '../ids';
import { normName, sourceHash } from '../hash';
import type { Blobs, Db, Stmt } from '../db/types';
import type { MenuSnapshot } from './types';
import { diffMenu, ARCHIVE_AFTER_MISSES, type MenuDiff } from './diff';
import { fitsPath, type MenuState, type StateItem } from './state';

/* ---------- reading the live state ---------- */

export async function loadState(db: Db, venueId: string): Promise<MenuState> {
  const venue = await db.prepare('SELECT default_lang FROM venues WHERE id = ?').bind(venueId).first<{ default_lang: string }>();
  const lang = venue?.default_lang ?? 'ka';
  const cats = await db.prepare(
    `SELECT c.id, c.parent_id, c.pos_id, c.position, COALESCE(t.name, '') AS name
       FROM categories c LEFT JOIN category_translations t ON t.category_id = c.id AND t.lang = ?
      WHERE c.venue_id = ? ORDER BY c.position`,
  ).bind(lang, venueId).all<{ id: string; parent_id: string | null; pos_id: string | null; position: number; name: string }>();
  const items = await db.prepare(
    `SELECT i.id, i.pos_id, i.category_id, i.is_available, i.is_archived, i.removed_at, i.missing_syncs, i.photo_key, i.position, i.source,
            COALESCE(t.name, '') AS name, COALESCE(t.description, '') AS description
       FROM items i LEFT JOIN item_translations t ON t.item_id = i.id AND t.lang = ?
      WHERE i.venue_id = ? ORDER BY i.position`,
  ).bind(lang, venueId).all<{ id: string; pos_id: string | null; category_id: string; is_available: number; is_archived: number; removed_at: string | null; missing_syncs: number; photo_key: string | null; position: number; source: 'pos' | 'admin'; name: string; description: string }>();
  const prices = await db.prepare(
    'SELECT id, item_id, label, price_minor, override_minor, pos_id, position, source, label_override, is_visible FROM item_prices WHERE venue_id = ? ORDER BY position',
  ).bind(venueId).all<{ id: string; item_id: string; label: string; price_minor: number; override_minor: number | null; pos_id: string | null; position: number; source: 'pos' | 'admin'; label_override: string | null; is_visible: number }>();
  const byItem = new Map<string, StateItem['prices']>();
  for (const p of prices.results) {
    const list = byItem.get(p.item_id) ?? [];
    list.push({ id: p.id, label: p.label, minor: p.price_minor, overrideMinor: p.override_minor, posId: p.pos_id, position: p.position, source: p.source, labelOverride: p.label_override, visible: !!p.is_visible });
    byItem.set(p.item_id, list);
  }
  return {
    venueId, lang,
    categories: cats.results.map((c) => ({ id: c.id, parentId: c.parent_id, posId: c.pos_id, name: c.name, position: c.position })),
    items: items.results.map((i) => ({
      id: i.id, posId: i.pos_id, categoryId: i.category_id, name: i.name,
      isAvailable: !!i.is_available, isArchived: !!i.is_archived, removedByOwner: !!i.removed_at, missingSyncs: i.missing_syncs,
      photoKey: i.photo_key, hasDescription: !!i.description, position: i.position, source: i.source,
      prices: byItem.get(i.id) ?? [],
    })),
  };
}

/* ---------- snapshots ---------- */

export interface SnapshotPayload {
  version: 1;
  venueId: string;
  lang: string;
  takenAt: string;
  categories: MenuState['categories'];
  items: (Omit<StateItem, 'photoKey' | 'hasDescription'>)[];
}

export function payloadOf(state: MenuState): SnapshotPayload {
  return {
    version: 1, venueId: state.venueId, lang: state.lang, takenAt: new Date().toISOString(),
    categories: state.categories,
    items: state.items.map(({ photoKey: _p, hasDescription: _d, ...rest }) => rest),
  };
}

/** Writes the immutable payload to R2 and returns the statements that record it and flip the pointer. */
async function snapshotStatements(db: Db, blobs: Blobs, state: MenuState, opts: { syncRunId: string | null; userId: string | null }): Promise<{ id: string; stmts: Stmt[] }> {
  const id = newId('s_');
  const key = `snapshots/${state.venueId}/${id}.json`;
  await blobs.put(key, JSON.stringify(payloadOf(state)), { httpMetadata: { contentType: 'application/json' } });
  const active = state.items.filter((i) => !i.isArchived).length;
  return {
    id,
    stmts: [
      db.prepare('UPDATE snapshots SET is_current = 0 WHERE venue_id = ? AND is_current = 1').bind(state.venueId),
      db.prepare('INSERT INTO snapshots (id, venue_id, r2_key, item_count, is_current, sync_run_id, created_by) VALUES (?, ?, ?, ?, 1, ?, ?)')
        .bind(id, state.venueId, key, active, opts.syncRunId, opts.userId),
    ],
  };
}

/** Snapshots kept per restaurant besides the first (the menu before any import): the import page lists 12. */
export const SNAPSHOTS_KEPT = 20;
/** Drops older snapshots (rows and their R2 files) past the newest SNAPSHOTS_KEPT. Never the current one or the
 *  baseline. Never throws: a failed clean-up must not fail the import that triggered it. */
export async function pruneSnapshots(db: Db, blobs: Blobs, venueId: string, keep = SNAPSHOTS_KEPT): Promise<number> {
  try {
    const old = (await db.prepare(
      `SELECT id, r2_key FROM snapshots WHERE venue_id = ? AND is_current = 0
         AND id NOT IN (SELECT id FROM snapshots WHERE venue_id = ? ORDER BY created_at DESC, id DESC LIMIT ?)
         AND id <> (SELECT id FROM snapshots WHERE venue_id = ? ORDER BY created_at, id LIMIT 1)`,
    ).bind(venueId, venueId, keep, venueId).all<{ id: string; r2_key: string }>()).results;
    if (!old.length) return 0;
    await db.batch(old.map((o) => db.prepare('DELETE FROM snapshots WHERE id = ? AND venue_id = ?').bind(o.id, venueId)));
    if (blobs.delete) await blobs.delete(old.map((o) => o.r2_key));
    return old.length;
  } catch (e) {
    console.warn('pruneSnapshots', (e as Error).message);
    return 0;
  }
}

/** The first import takes a baseline so the owner can always roll back to the menu before it. */
export async function ensureBaseline(db: Db, blobs: Blobs, venueId: string, userId: string | null): Promise<string | null> {
  const has = await db.prepare('SELECT id FROM snapshots WHERE venue_id = ? LIMIT 1').bind(venueId).first();
  if (has) return null;
  const state = await loadState(db, venueId);
  const { id, stmts } = await snapshotStatements(db, blobs, state, { syncRunId: null, userId });
  stmts.push(audit(db, venueId, userId, 'snapshot.baseline', 'snapshot', id, { items: state.items.length }));
  await db.batch(stmts);
  return id;
}

function audit(db: Db, venueId: string, userId: string | null, action: string, entity: string, entityId: string, detail: unknown): Stmt {
  return db.prepare('INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(venueId, userId, action, entity, entityId, JSON.stringify(detail));
}

/* ---------- apply ---------- */

export interface ApplyResult { diff: MenuDiff; snapshotId: string; added: number; changed: number; archived: number }

export async function applySnapshot(
  db: Db, blobs: Blobs,
  args: { venueId: string; snapshot: MenuSnapshot; syncRunId: string; userId: string | null },
): Promise<ApplyResult> {
  const { venueId, snapshot, syncRunId, userId } = args;
  await ensureBaseline(db, blobs, venueId, userId);
  const state = await loadState(db, venueId);
  const diff = diffMenu(snapshot, state);
  const lang = snapshot.lang || state.lang;
  const stmts: Stmt[] = [];
  const now = new Date().toISOString();

  // categories: match by POS ID, then by path, then by a unique leaf name anywhere (owners move categories under sections)
  const catIdByPath = new Map<string, string>();
  const pathKey = (p: string[]) => p.map(normName).join('>');
  const stateCatPath = (id: string): string[] => {
    const byId = new Map(state.categories.map((c) => [c.id, c]));
    const out: string[] = []; let c = byId.get(id); let g = 0;
    while (c && g++ < 10) { out.unshift(c.name); c = c.parentId ? byId.get(c.parentId) : undefined; }
    return out;
  };
  for (const c of state.categories) catIdByPath.set(pathKey(stateCatPath(c.id)), c.id);
  const leafIndex = new Map<string, string[]>();
  for (const c of state.categories) leafIndex.set(normName(c.name), [...(leafIndex.get(normName(c.name)) ?? []), c.id]);
  let catPos = state.categories.reduce((m, c) => Math.max(m, c.position), 0);
  const resolveCategory = (path: string[]): string => {
    const k = pathKey(path);
    const known = catIdByPath.get(k);
    if (known) return known;
    const leaf = leafIndex.get(normName(path[path.length - 1] ?? '')) ?? [];
    if (leaf.length === 1) { catIdByPath.set(k, leaf[0]!); return leaf[0]!; }
    const parentId = path.length > 1 ? resolveCategory(path.slice(0, -1)) : null;
    const id = newId('c_');
    catPos += 1;
    stmts.push(db.prepare('INSERT INTO categories (id, venue_id, parent_id, position, is_visible, source) VALUES (?, ?, ?, ?, 1, ?)')
      .bind(id, venueId, parentId, catPos, 'pos'));
    stmts.push(db.prepare('INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES (?, ?, ?, ?, 1)')
      .bind(id, venueId, lang, path[path.length - 1] ?? ''));
    catIdByPath.set(k, id);
    leafIndex.set(normName(path[path.length - 1] ?? ''), [id]);
    return id;
  };

  const liveById = new Map(state.items.map((i) => [i.id, i]));
  const posInCat = new Map<string, number>();
  for (const i of state.items) posInCat.set(i.categoryId, Math.max(posInCat.get(i.categoryId) ?? 0, i.position));
  let added = 0, changed = 0, archived = 0;

  for (const s of snapshot.items) {
    const liveId = diff.matches[s.key];
    if (!liveId) {
      const categoryId = resolveCategory(s.categoryPath);
      const id = newId('i_');
      const position = (posInCat.get(categoryId) ?? 0) + 1;
      posInCat.set(categoryId, position);
      stmts.push(db.prepare(
        `INSERT INTO items (id, venue_id, category_id, pos_id, is_available, is_visible, is_archived, missing_syncs, position, source)
         VALUES (?, ?, ?, ?, 1, 1, 0, 0, ?, 'pos')`).bind(id, venueId, categoryId, s.posId ?? null, position));
      stmts.push(db.prepare('INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, ?, 1)')
        .bind(id, venueId, lang, s.name, s.description ?? '', await sourceHash(s.name, s.description ?? '')));
      s.prices.forEach((p, n) => stmts.push(db.prepare(
        'INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, position) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(newId('p_'), id, venueId, p.posId ?? null, p.label, p.minor, n)));
      added++;
      continue;
    }
    const live = liveById.get(liveId)!;
    const categoryId = fitsPath(stateCatPath(live.categoryId), s.categoryPath, normName) ? live.categoryId : resolveCategory(s.categoryPath);
    const wasChanged = diff.changed.some((c) => c.itemId === liveId);
    if (wasChanged) changed++;
    // POS-owned: name, prices, availability, category. Admin-owned fields are not touched.
    // a dish the owner removed stays removed (is_archived kept at 1) until the owner restores it
    stmts.push(db.prepare(
      `UPDATE items SET category_id = ?, pos_id = COALESCE(?, pos_id), is_available = 1, is_archived = CASE WHEN removed_at IS NULL THEN 0 ELSE 1 END, missing_syncs = 0, source = CASE WHEN source = 'admin' THEN 'admin' ELSE 'pos' END, updated_at = ?
        WHERE id = ? AND venue_id = ?`).bind(categoryId, s.posId ?? null, now, liveId, venueId));
    stmts.push(db.prepare(
      `INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, '', 1)
       ON CONFLICT(item_id, lang) DO UPDATE SET name = excluded.name,
         description = CASE WHEN item_translations.description = '' THEN excluded.description ELSE item_translations.description END`)
      .bind(liveId, venueId, lang, s.name, s.description ?? ''));
    // a pair the owner confirmed as the same dish keeps the name guests know (and so its checked translations)
    if (snapshot.links?.[s.key] === liveId && normName(live.name) !== normName(s.name)) {
      stmts.push(db.prepare('UPDATE item_translations SET name_override = COALESCE(name_override, ?) WHERE item_id = ? AND lang = ?').bind(live.name, liveId, lang));
    }
    // prices: matched by size label. The owner's override, display label and hidden state survive; POS sizes gone
    // from the file go; sizes the owner added stay. A POS size with the label of one the owner added takes it over,
    // and the owner's price is kept as an override so guests see no change.
    const liveBy = new Map<string, (typeof live.prices)[number]>();
    for (const p of live.prices) if (p.source !== 'admin' || !liveBy.has(normName(p.label))) liveBy.set(normName(p.label), p);
    const keep = new Set<string>();
    s.prices.forEach((p, n) => {
      const l = liveBy.get(normName(p.label));
      if (l && !keep.has(l.id)) {
        keep.add(l.id);
        stmts.push(db.prepare(
          `UPDATE item_prices SET override_minor = CASE WHEN source = 'admin' AND override_minor IS NULL AND price_minor <> ? THEN price_minor ELSE override_minor END,
             price_minor = ?, label = ?, pos_id = COALESCE(?, pos_id), position = ?, source = 'pos' WHERE id = ? AND venue_id = ?`)
          .bind(p.minor, p.minor, p.label, p.posId ?? null, n, l.id, venueId));
      } else {
        stmts.push(db.prepare(`INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, position, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'pos')`)
          .bind(newId('p_'), liveId, venueId, p.posId ?? null, p.label, p.minor, n));
      }
    });
    let extra = s.prices.length;
    for (const l of live.prices) {
      if (keep.has(l.id)) continue;
      if (l.source === 'admin') stmts.push(db.prepare('UPDATE item_prices SET position = ? WHERE id = ? AND venue_id = ?').bind(extra++, l.id, venueId));
      else stmts.push(db.prepare('DELETE FROM item_prices WHERE id = ? AND venue_id = ?').bind(l.id, venueId));
    }
  }

  for (const m of diff.missing) {
    stmts.push(db.prepare('UPDATE items SET missing_syncs = ?, is_archived = ?, updated_at = ? WHERE id = ? AND venue_id = ?')
      .bind(m.missesAfter, m.missesAfter >= ARCHIVE_AFTER_MISSES ? 1 : 0, now, m.itemId, venueId));
    if (m.willArchive) archived++;
  }

  const summary = { added, changed, unchanged: diff.unchanged, missing: diff.missing.length, archived, photosKept: diff.photosKept };
  stmts.push(db.prepare(`UPDATE sync_runs SET status = 'applied', applied_at = ?, summary_json = ? WHERE id = ? AND venue_id = ?`)
    .bind(now, JSON.stringify(summary), syncRunId, venueId));
  stmts.push(db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(now, venueId));
  stmts.push(audit(db, venueId, userId, 'import.apply', 'sync_run', syncRunId, summary));

  // 1. one transaction (D1 batch is atomic)
  await db.batch(stmts);
  // 2. snapshot of the result to R2, 3. flip the pointer and log it
  const after = await loadState(db, venueId);
  const snap = await snapshotStatements(db, blobs, after, { syncRunId, userId });
  await db.batch([...snap.stmts, audit(db, venueId, userId, 'snapshot.create', 'snapshot', snap.id, { syncRunId })]);
  await pruneSnapshots(db, blobs, venueId);
  return { diff, snapshotId: snap.id, added, changed, archived };
}

/* ---------- rollback ---------- */

export async function rollbackTo(db: Db, blobs: Blobs, args: { venueId: string; snapshotId: string; userId: string | null }): Promise<{ restored: number; archived: number }> {
  const { venueId, snapshotId, userId } = args;
  const row = await db.prepare('SELECT r2_key FROM snapshots WHERE id = ? AND venue_id = ?').bind(snapshotId, venueId).first<{ r2_key: string }>();
  if (!row) throw new Error('snapshot_not_found');
  const obj = await blobs.get(row.r2_key);
  if (!obj) throw new Error('snapshot_payload_missing');
  const payload = JSON.parse(await obj.text()) as SnapshotPayload;
  if (payload.venueId !== venueId) throw new Error('snapshot_venue_mismatch');
  const state = await loadState(db, venueId);
  const now = new Date().toISOString();
  const stmts: Stmt[] = [];
  const inSnap = new Set(payload.items.map((i) => i.id));
  const existingCats = new Set(state.categories.map((c) => c.id));
  for (const c of payload.categories) {
    if (!existingCats.has(c.id)) {
      stmts.push(db.prepare('INSERT INTO categories (id, venue_id, parent_id, pos_id, position, is_visible, source) VALUES (?, ?, ?, ?, ?, 1, ?)')
        .bind(c.id, venueId, c.parentId, c.posId, c.position, 'pos'));
      stmts.push(db.prepare('INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES (?, ?, ?, ?, 1)')
        .bind(c.id, venueId, payload.lang, c.name));
    }
  }
  const live = new Map(state.items.map((i) => [i.id, i]));
  let restored = 0, archived = 0;
  for (const it of payload.items) {
    // a dish added by hand that still exists is the owner's, not the snapshot's, and a dish the owner removed
    // stays removed: leave both as they are today
    if (live.get(it.id)?.source === 'admin' || live.get(it.id)?.removedByOwner) continue;
    if (!live.has(it.id)) {
      stmts.push(db.prepare(`INSERT INTO items (id, venue_id, category_id, pos_id, is_available, is_visible, is_archived, missing_syncs, position, source)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`).bind(it.id, venueId, it.categoryId, it.posId, it.isAvailable ? 1 : 0, it.isArchived ? 1 : 0, it.missingSyncs, it.position, it.source));
    } else {
      stmts.push(db.prepare('UPDATE items SET category_id = ?, pos_id = ?, is_available = ?, is_archived = ?, missing_syncs = ?, updated_at = ? WHERE id = ? AND venue_id = ?')
        .bind(it.categoryId, it.posId, it.isAvailable ? 1 : 0, it.isArchived ? 1 : 0, it.missingSyncs, now, it.id, venueId));
    }
    stmts.push(db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT(item_id, lang) DO UPDATE SET name = excluded.name`).bind(it.id, venueId, payload.lang, it.name));
    // POS sizes back to the snapshot, keeping today's owner settings (override, display label, shown) for labels
    // that still exist. Sizes the owner added are the owner's: today's stay, and the snapshot's are not brought back.
    const today = live.get(it.id)?.prices ?? [];
    const owner = new Map(today.filter((p) => p.source !== 'admin').map((p) => [normName(p.label), p]));
    const ownerIds = new Set(today.filter((p) => p.source === 'admin').map((p) => p.id));
    stmts.push(db.prepare(`DELETE FROM item_prices WHERE item_id = ? AND venue_id = ? AND source = 'pos'`).bind(it.id, venueId));
    for (const p of it.prices) {
      if (p.source === 'admin' || ownerIds.has(p.id)) continue;
      const o = owner.get(normName(p.label));
      stmts.push(db.prepare('INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, override_minor, position, source, label_override, is_visible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, \'pos\', ?, ?)')
        .bind(p.id, it.id, venueId, p.posId, p.label, p.minor, o?.overrideMinor ?? null, p.position, o?.labelOverride ?? null, o?.visible === false ? 0 : 1));
    }
    let after = it.prices.reduce((m, p) => Math.max(m, p.position + 1), 0);
    for (const p of today) if (p.source === 'admin') stmts.push(db.prepare('UPDATE item_prices SET position = ? WHERE id = ? AND venue_id = ?').bind(after++, p.id, venueId));
    restored++;
  }
  for (const i of state.items) {
    if (!inSnap.has(i.id) && !i.isArchived && i.source !== 'admin') {
      stmts.push(db.prepare('UPDATE items SET is_archived = 1, updated_at = ? WHERE id = ? AND venue_id = ?').bind(now, i.id, venueId));
      archived++;
    }
  }
  const runId = newId('r_');
  stmts.push(db.prepare(`INSERT INTO sync_runs (id, venue_id, kind, adapter, status, summary_json, created_by, applied_at) VALUES (?, ?, 'rollback', 'snapshot', 'applied', ?, ?, ?)`)
    .bind(runId, venueId, JSON.stringify({ snapshotId, restored, archived }), userId, now));
  stmts.push(db.prepare('UPDATE snapshots SET is_current = 0 WHERE venue_id = ? AND is_current = 1').bind(venueId));
  stmts.push(db.prepare('UPDATE snapshots SET is_current = 1 WHERE id = ? AND venue_id = ?').bind(snapshotId, venueId));
  stmts.push(db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(now, venueId));
  stmts.push(audit(db, venueId, userId, 'snapshot.rollback', 'snapshot', snapshotId, { restored, archived }));
  await db.batch(stmts);
  return { restored, archived };
}
