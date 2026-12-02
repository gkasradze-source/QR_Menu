import type { APIRoute } from 'astro';
import { ctx, json, published, translateLater } from '../../../../lib/http/admin';
import { applySnapshot, loadState } from '../../../../lib/import/apply';
import { canApply, validate } from '../../../../lib/import/validate';
import { normName } from '../../../../lib/hash';
import type { MenuSnapshot } from '../../../../lib/import/types';
import type { Blobs } from '../../../../lib/db/types';

/** Applies a previewed import: one D1 transaction, then the snapshot goes to R2 and becomes current. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const body = await request.json().catch(() => null) as { runId?: string; acknowledged?: string[]; links?: Record<string, string> } | null;
  const run = await db.prepare(`SELECT id, status, preview_key FROM sync_runs WHERE id = ? AND venue_id = ? AND kind = 'import'`).bind(body?.runId ?? '', venueId)
    .first<{ id: string; status: string; preview_key: string | null }>();
  if (!run || !run.preview_key) return json({ error: 'not_found' }, 404);
  if (run.status !== 'previewed') return json({ error: 'already_' + run.status }, 409);
  const obj = await media.get(run.preview_key);
  if (!obj) return json({ error: 'preview_expired' }, 410);
  const snapshot = JSON.parse(await obj.text()) as MenuSnapshot;
  // "same dish" pairs the owner ticked in the preview
  if (body?.links && typeof body.links === 'object') {
    const keys = new Set(snapshot.items.map((i) => i.key));
    snapshot.links = Object.fromEntries(Object.entries(body.links).filter(([k, v]) => keys.has(k) && typeof v === 'string' && /^i_[\w-]{4,40}$/.test(v)).slice(0, 2000));
  }
  // validate again against the menu as it is now, not as it was at preview time
  const v = validate(snapshot, await loadState(db, venueId));
  const ack = Array.isArray(body?.acknowledged) ? body!.acknowledged.map(String) : [];
  if (!canApply(v, ack)) return json({ error: v.errors.length ? 'has_errors' : 'needs_ack', errors: v.errors, ackRequired: v.ackRequired }, 409);
  try {
    const r = await applySnapshot(db, media as unknown as Blobs, { venueId, snapshot, syncRunId: run.id, userId });
    await published(locals, url.origin);
    translateLater(locals, url.origin);
    // dishes whose file row has a photo URL and that have no photo yet: the browser fetches, resizes and uploads them
    const noPhoto = (await db.prepare(
      `SELECT i.id, i.pos_id, t.name FROM items i JOIN venues v ON v.id = i.venue_id JOIN item_translations t ON t.item_id = i.id AND t.lang = v.default_lang
       WHERE i.venue_id = ? AND i.photo_key IS NULL AND i.is_archived = 0`).bind(venueId).all<{ id: string; pos_id: string | null; name: string }>()).results;
    const byPos = new Map(noPhoto.filter((i) => i.pos_id).map((i) => [i.pos_id!, i]));
    const byName = new Map(noPhoto.map((i) => [normName(i.name), i]));
    const photoTasks = snapshot.items.filter((s) => s.photoUrl).map((s) => {
      const hit = (s.posId && byPos.get(s.posId)) || byName.get(normName(s.name));
      return hit ? { itemId: hit.id, name: hit.name, url: s.photoUrl! } : null;
    }).filter(Boolean);
    return json({ ok: true, snapshotId: r.snapshotId, added: r.added, changed: r.changed, archived: r.archived, photosKept: r.diff.photosKept, photoTasks });
  } catch (e) {
    await db.prepare(`UPDATE sync_runs SET status = 'failed', summary_json = json_set(summary_json, '$.error', ?) WHERE id = ? AND venue_id = ?`).bind(String((e as Error).message).slice(0, 300), run.id, venueId).run();
    return json({ error: 'apply_failed', detail: String((e as Error).message) }, 500);
  }
};
