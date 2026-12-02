import type { APIRoute } from 'astro';
import { ctx } from '../../../lib/http/admin';

const MAX = 10 * 1024 * 1024;

/**
 * Fetches a photo URL from an import file so the browser can resize it (browsers can't read
 * other sites' images into a canvas). Signed-in admins only; images only; 10 MB cap.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  ctx(locals);
  let target: URL;
  try { target = new URL(url.searchParams.get('url') ?? ''); } catch { return new Response('bad url', { status: 400 }); }
  if (!['https:', 'http:'].includes(target.protocol) || target.port || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/.test(target.hostname)) {
    return new Response('blocked', { status: 400 });
  }
  const res = await fetch(target.toString(), { redirect: 'follow', headers: { Accept: 'image/*' } }).catch(() => null);
  if (!res || !res.ok) return new Response('fetch failed', { status: 502 });
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) return new Response('not an image', { status: 415 });
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX) return new Response('too large', { status: 413 });
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX) return new Response('too large', { status: 413 });
  return new Response(buf, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
};
