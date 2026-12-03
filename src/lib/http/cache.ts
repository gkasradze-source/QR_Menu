/**
 * Edge cache for guest pages: Cache API with our own stale-while-revalidate,
 * because Workers on workers.dev don't get the zone cache. Purged on publish.
 */
import { pickLang } from '../i18n';
import { ALL_LANGS } from '../langs';

const FRESH_S = 60;
const STALE_S = 86_400;
const THEMES = ['', 'typeset', 'night', 'compass', 'plate', 'grid'];
const LANG_KEYS = ['', ...ALL_LANGS];

/** One cache entry per page, language and theme preview; nothing else about the request matters. */
export function guestCacheKey(url: URL, acceptLanguage: string | null): string {
  const slug = url.pathname.split('/')[1] ?? '';
  const q = url.searchParams.get('lang');
  // '' = the venue's default language (no usable Accept-Language)
  const lang = q && (ALL_LANGS as readonly string[]).includes(q) ? q : pickLang(acceptLanguage, '' as never, ALL_LANGS);
  const t = url.searchParams.get('theme') ?? '';
  return keyFor(url.origin, slug, lang, THEMES.includes(t) ? t : '');
}
function keyFor(origin: string, slug: string, lang: string, theme: string) {
  return `${origin}/__guest/${slug}?l=${lang}&t=${theme}`;
}

export async function serveCached(
  key: string, ctx: { waitUntil(p: Promise<unknown>): void }, render: () => Promise<Response>,
): Promise<Response> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  if (!cache) return render();
  const hit = await cache.match(key);
  const age = hit ? (Date.now() - Number(hit.headers.get('x-stored-at') ?? 0)) / 1000 : Infinity;
  const store = async () => {
    const fresh = await render();
    if (fresh.status !== 200) return fresh;
    const body = await fresh.arrayBuffer();
    const headers = new Headers(fresh.headers);
    headers.set('x-stored-at', String(Date.now()));
    // the Cache API needs a cacheable response; browsers still get max-age=0 below
    headers.set('Cache-Control', `public, max-age=${STALE_S}`);
    await cache.put(key, new Response(body, { status: 200, headers }));
    return new Response(body, { status: 200, headers: clientHeaders(headers, 'MISS') });
  };
  if (hit && age < FRESH_S) return new Response(hit.body, { status: 200, headers: clientHeaders(hit.headers, 'HIT') });
  if (hit && age < STALE_S) {
    ctx.waitUntil(store().catch(() => undefined));
    return new Response(hit.body, { status: 200, headers: clientHeaders(hit.headers, 'STALE') });
  }
  return store();
}

function clientHeaders(h: Headers, state: string): Headers {
  const out = new Headers(h);
  out.delete('x-stored-at');
  out.set('Cache-Control', `public, max-age=0, s-maxage=${FRESH_S}, stale-while-revalidate=${STALE_S}`);
  out.set('x-menu-cache', state);
  return out;
}

/** Drop every cached variant of a venue's guest page in this data centre, and through the zone API when configured. */
export async function purgeVenue(origin: string, slug: string, env: { CF_PURGE_TOKEN?: string; CF_ZONE_ID?: string }): Promise<void> {
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const keys: string[] = [];
  for (const l of LANG_KEYS) for (const t of THEMES) keys.push(keyFor(origin, slug, l, t));
  if (cache) await Promise.all(keys.map((k) => cache.delete(k)));
  if (env.CF_PURGE_TOKEN && env.CF_ZONE_ID) {
    // Custom-domain deployments: also purge the public URLs from the zone cache.
    const files = [`${origin}/${slug}`, ...['ka', 'en', 'ru'].map((l) => `${origin}/${slug}?lang=${l}`)];
    await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/purge_cache`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_PURGE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files }),
    }).catch(() => undefined);
  }
}
