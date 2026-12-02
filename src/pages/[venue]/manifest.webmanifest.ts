import type { APIRoute } from 'astro';
import { THEMES } from '../../lib/themes';
import { parseTheme } from '../../lib/db/menu';

export const GET: APIRoute = async ({ params, locals }) => {
  const v = await locals.runtime.env.DB.prepare('SELECT slug, name, theme_json FROM venues WHERE slug = ?')
    .bind(params.venue ?? '').first<{ slug: string; name: string; theme_json: string }>();
  if (!v) return new Response('Not found', { status: 404 });
  const theme = THEMES[parseTheme(v.theme_json).style];
  return new Response(JSON.stringify({
    name: v.name, short_name: v.name.slice(0, 12), start_url: `/${v.slug}`, scope: `/${v.slug}`,
    display: 'standalone', background_color: theme.bg, theme_color: theme.themeColor,
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });
};
