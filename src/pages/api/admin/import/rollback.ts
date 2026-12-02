import type { APIRoute } from 'astro';
import { ctx, json, published } from '../../../../lib/http/admin';
import { rollbackTo } from '../../../../lib/import/apply';
import type { Blobs } from '../../../../lib/db/types';

export const POST: APIRoute = async ({ locals, request, url }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const body = await request.json().catch(() => null) as { snapshotId?: string } | null;
  const snap = await db.prepare('SELECT id FROM snapshots WHERE id = ? AND venue_id = ?').bind(body?.snapshotId ?? '', venueId).first();
  if (!snap) return json({ error: 'not_found' }, 404);
  const r = await rollbackTo(db, media as unknown as Blobs, { venueId, snapshotId: body!.snapshotId!, userId });
  await published(locals, url.origin);
  return json({ ok: true, ...r });
};
