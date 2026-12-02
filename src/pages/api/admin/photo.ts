import type { APIRoute } from 'astro';
import { ctx, json, published } from '../../../lib/http/admin';
import { sha256Hex } from '../../../lib/hash';
import { audit } from '../../../lib/db/admin';

const MAX = 3 * 1024 * 1024;
const TYPES = ['image/webp', 'image/jpeg'];

/** Stores both sizes under a content hash (immutable URLs) and points the dish at it. Photos are admin-owned: imports never touch them. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const f = await request.formData();
  const itemId = String(f.get('item') ?? '');
  const catId = String(f.get('category') ?? '');
  const f400 = f.get('f400'), f800 = f.get('f800');
  if (!(f400 instanceof File) || !(f800 instanceof File)) return json({ error: 'missing_files' }, 400);
  if (f400.size > MAX || f800.size > MAX || !TYPES.includes(f400.type) || !TYPES.includes(f800.type)) return json({ error: 'bad_image' }, 400);
  const table = catId ? 'categories' : 'items';
  const targetId = catId || itemId;
  const item = await db.prepare(`SELECT id, photo_key FROM ${table} WHERE id = ? AND venue_id = ?`).bind(targetId, venueId).first<{ id: string; photo_key: string | null }>();
  if (!item) return json({ error: 'not_found' }, 404);
  const b800 = await f800.arrayBuffer();
  const key = (await sha256Hex(b800)).slice(0, 24);
  const meta = (t: string) => ({ httpMetadata: { contentType: t, cacheControl: 'public, max-age=31536000, immutable' } });
  await Promise.all([
    media.put(`p/${key}-400.webp`, await f400.arrayBuffer(), meta(f400.type)),
    media.put(`p/${key}-800.webp`, b800, meta(f800.type)),
  ]);
  await db.batch([
    catId
      ? db.prepare('UPDATE categories SET photo_key = ? WHERE id = ? AND venue_id = ?').bind(key, catId, venueId)
      : db.prepare('UPDATE items SET photo_key = ?, updated_at = ? WHERE id = ? AND venue_id = ?').bind(key, new Date().toISOString(), itemId, venueId),
    audit(db, venueId, userId, catId ? 'category.photo' : 'item.photo', catId ? 'category' : 'item', targetId, { from: item.photo_key, to: key }),
  ]);
  await published(locals, url.origin);
  return json({ ok: true, key });
};

export const DELETE: APIRoute = async ({ locals, url }) => {
  const { db, venueId, userId } = ctx(locals);
  const catId = url.searchParams.get('category');
  const itemId = catId ?? url.searchParams.get('item') ?? '';
  const r = await db.prepare(`UPDATE ${catId ? 'categories' : 'items'} SET photo_key = NULL WHERE id = ? AND venue_id = ?`).bind(itemId, venueId).run() as { meta?: { changes?: number } };
  await db.batch([audit(db, venueId, userId, catId ? 'category.photo_removed' : 'item.photo_removed', catId ? 'category' : 'item', itemId)]);
  await published(locals, url.origin);
  return json({ ok: true, changes: r.meta?.changes ?? null });
};
