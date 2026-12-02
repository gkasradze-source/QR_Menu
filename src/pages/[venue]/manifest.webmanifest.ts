import type { APIRoute } from 'astro';
import { THEMES } from '../../lib/themes';
import { parseTheme } from '../../lib/db/menu';

export const GET: APIRoute = async ({ params, locals }) => {
  const v = await locals.runtime.env.DB.prepare('SELECT slug, name, theme_json FROM venues WHERE slug = ?')
    .bind(params.venue ?? '').first<{ slug: string; name: string; theme_json: string }>();
  if (!v) return new Response('Not found', { status: 404 });
  const t = parseTheme(v.theme_json);
  const theme = THEMES[t.style];
  const icons: { src: string; sizes: string; type?: string }[] = [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }];
  if (t.logoKey) icons.unshift({ src: `/media/${t.logoKey}`, sizes: `${t.logoW}x${t.logoH}` });
  return new Response(JSON.stringify({
    name: v.name, short_name: v.name.slice(0, 12), start_url: `/${v.slug}`, scope: `/${v.slug}`,
    display: 'standalone', background_color: theme.bg, theme_color: theme.themeColor,
    icons,
  }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });
};
