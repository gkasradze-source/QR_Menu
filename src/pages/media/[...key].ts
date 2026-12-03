import type { APIRoute } from 'astro';

/** Photos and logos from R2. Keys are content hashes, so they never change and can be cached for a year. */
export const GET: APIRoute = async ({ params, locals, request }) => {
  const key = params.key ?? '';
  if (!/^(p|l)\/[a-f0-9]{16,64}(-(400|800|1600))?\.webp$/.test(key)) return new Response('Not found', { status: 404 });
  const etag = `"${key}"`;
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
  const obj = await locals.runtime.env.MEDIA.get(key);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, {
    headers: { 'Content-Type': obj.httpMetadata?.contentType ?? 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: etag },
  });
};
