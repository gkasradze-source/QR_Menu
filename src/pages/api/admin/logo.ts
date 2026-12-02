import type { APIRoute } from 'astro';
import { ctx, json, published } from '../../../lib/http/admin';
import { sha256Hex } from '../../../lib/hash';
import { audit, getVenue } from '../../../lib/db/admin';

const TYPES = ['image/webp', 'image/png', 'image/jpeg'];

/** The browser resizes the logo (longest side 512 px, transparency kept) and sends its size with it. */
export const POST: APIRoute = async ({ locals, request, url }) => {
  const { db, media, venueId, userId } = ctx(locals);
  const form = await request.formData();
  const f = form.get('logo');
  const w = Math.round(Number(form.get('w'))), h = Math.round(Number(form.get('h')));
  if (!(f instanceof File) || f.size > 1024 * 1024 || !TYPES.includes(f.type)) return json({ error: 'bad_image' }, 400);
  if (!(w >= 1 && w <= 4096 && h >= 1 && h <= 4096)) return json({ error: 'bad_size' }, 400);
  const buf = await f.arrayBuffer();
  const key = `l/${(await sha256Hex(buf)).slice(0, 24)}.webp`; // served with its real type
  await media.put(key, buf, { httpMetadata: { contentType: f.type, cacheControl: 'public, max-age=31536000, immutable' } });
  const v = await getVenue(db, venueId);
  const theme = { ...v.theme, logoKey: key, logoW: w, logoH: h };
  await db.batch([db.prepare('UPDATE venues SET theme_json = ? WHERE id = ?').bind(JSON.stringify(theme), venueId), audit(db, venueId, userId, 'venue.logo', 'venue', venueId, { key })]);
  await published(locals, url.origin);
  return json({ ok: true, key, w, h });
};

/** Takes the logo off the menu. The file stays in storage (keys are content hashes and may be cached). */
export const DELETE: APIRoute = async ({ locals, url }) => {
  const { db, venueId, userId } = ctx(locals);
  const v = await getVenue(db, venueId);
  const { logoKey: _k, logoW: _w, logoH: _h, logoHasName: _n, logoPlate: _p, ...theme } = v.theme;
  await db.batch([db.prepare('UPDATE venues SET theme_json = ? WHERE id = ?').bind(JSON.stringify(theme), venueId), audit(db, venueId, userId, 'venue.logo.remove', 'venue', venueId, {})]);
  await published(locals, url.origin);
  return json({ ok: true });
};
