import type { APIRoute } from 'astro';
import { ctx, json } from '../../../lib/http/admin';
import { sha256Hex } from '../../../lib/hash';

const MAX = 4 * 1024 * 1024;
const TYPES = ['image/webp', 'image/jpeg'];

/**
 * Front page photos (hero, tiles, location). The browser sends the whole photo, uncropped, 800 and 1600 px wide.
 * Stored under a content hash; the page saves the key with the rest of the front page form.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  const { media } = ctx(locals);
  const f = await request.formData();
  const f800 = f.get('f800'), f1600 = f.get('f1600');
  if (!(f800 instanceof File) || !(f1600 instanceof File)) return json({ error: 'missing_files' }, 400);
  if (f800.size > MAX || f1600.size > MAX || !TYPES.includes(f800.type) || !TYPES.includes(f1600.type)) return json({ error: 'bad_image' }, 400);
  const b1600 = await f1600.arrayBuffer();
  const key = (await sha256Hex(b1600)).slice(0, 24);
  const meta = (t: string) => ({ httpMetadata: { contentType: t, cacheControl: 'public, max-age=31536000, immutable' } });
  await Promise.all([media.put(`p/${key}-800.webp`, await f800.arrayBuffer(), meta(f800.type)), media.put(`p/${key}-1600.webp`, b1600, meta(f1600.type))]);
  return json({ ok: true, key });
};
