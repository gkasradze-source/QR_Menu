import type { APIRoute } from 'astro';
import { ctx, json, published } from '../../../lib/http/admin';
import { sha256Hex } from '../../../lib/hash';
import { audit, getVenue } from '../../../lib/db/admin';

export const POST: APIRoute = async ({ locals, request, url }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const f = (await request.formData()).get('logo');
  if (!(f instanceof File) || f.size > 1024 * 1024 || !['image/webp', 'image/jpeg'].includes(f.type)) return json({ error: 'bad_image' }, 400);
  const buf = await f.arrayBuffer();
  const key = `l/${(await sha256Hex(buf)).slice(0, 24)}.webp`;
  await media.put(key, buf, { httpMetadata: { contentType: f.type, cacheControl: 'public, max-age=31536000, immutable' } });
  const v = await getVenue(db, venueId);
  const theme = { ...v.theme, logoKey: key };
  await db.batch([db.prepare('UPDATE venues SET theme_json = ? WHERE id = ?').bind(JSON.stringify(theme), venueId), audit(db, venueId, userId, 'venue.logo', 'venue', venueId, { key })]);
  await published(locals, url.origin);
  return json({ ok: true, key });
};
