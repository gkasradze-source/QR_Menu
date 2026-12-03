import type { APIRoute } from 'astro';
import { THEMES } from '../../lib/themes';
import { parseTheme } from '../../lib/db/menu';
import { HOME_BG, parseHome } from '../../lib/home';

export const GET: APIRoute = async ({ params, locals }) => {
  const v = await locals.runtime.env.DB.prepare('SELECT slug, name, theme_json, home_json FROM venues WHERE slug = ?')
    .bind(params.venue ?? '').first<{ slug: string; name: string; theme_json: string; home_json: string | null }>();
  if (!v) return new Response('Not found', { status: 404 });
  const t = parseTheme(v.theme_json);
  const theme = THEMES[t.style];
  // with the front page on, the phone's splash screen and bar match it, not the menu version behind it
  const home = parseHome(v.home_json);
  const bg = home.on ? HOME_BG[home.look] : theme.bg;
  const icons: { src: string; sizes: string; type?: string }[] = [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }];
  if (t.logoKey) icons.unshift({ src: `/media/${t.logoKey}`, sizes: `${t.logoW}x${t.logoH}` });
  return new Response(JSON.stringify({
    name: v.name, short_name: t.appName || v.name.slice(0, 12), start_url: `/${v.slug}`, scope: `/${v.slug}`,
    display: 'standalone', background_color: bg, theme_color: home.on ? bg : theme.themeColor,
    icons,
  }), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });
};
