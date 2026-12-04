import { defineMiddleware } from 'astro:middleware';
import { PLATFORM_COOKIE, SESSION_COOKIE, readSession } from './lib/auth/session';
import { resolveAdminVenue } from './lib/platform';
import { guestCacheKey, serveCached } from './lib/http/cache';
import { ADMIN_LANG_COOKIE, adminLangOf, translateHtml, trKa } from './lib/admin-i18n';
import { RU } from './lib/admin-ru';
import { KA } from './lib/admin-ka';
import adminI18nJs from './scripts/admin-i18n.js?raw';

const RU_SCRIPT = `<script>window.__qmRU=${JSON.stringify(RU).replace(/</g, '\\u003c')};${adminI18nJs}</script>`;

/** A Russian admin page: the HTML translated, plus the dictionary and translator for what its scripts write. */
const KA_SCRIPT = `<script>window.__qmRU=${JSON.stringify(KA).replace(/</g, '\\u003c')};${adminI18nJs}</script>`;
/** The finished admin page in Russian or Georgian (pages are written in English). */
async function translated(res: Response, lang: 'ru' | 'ka'): Promise<Response> {
  if (!res.headers.get('Content-Type')?.startsWith('text/html') || !res.body) return res;
  const html = translateHtml(await res.text(), lang === 'ka' ? trKa : undefined).replace(/<body([^>]*)>/i, (b) => b + (lang === 'ka' ? KA_SCRIPT : RU_SCRIPT));
  const out = new Response(html, res);
  out.headers.set('Content-Language', lang);
  return out;
}

const RESERVED = new Set(['admin', 'api', 'media', 't', 'staff', 'fonts', 'sw.js', 'favicon.svg', '_astro', 'robots.txt', 'help', 'platform']);
const SECURITY: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
};

function secure(res: Response, admin: boolean, selfFrame = false): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) r.headers.set(k, v);
  // the QR page shows its own print preview in a frame: only that page may be framed, and only by this site
  if (selfFrame) r.headers.set('Content-Security-Policy', SECURITY['Content-Security-Policy']!.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
  if (admin) { r.headers.set('Cache-Control', 'no-store'); r.headers.set('X-Robots-Tag', 'noindex'); }
  if (!r.headers.get('Content-Type')?.includes('charset') && r.headers.get('Content-Type')?.startsWith('text/html')) r.headers.set('Content-Type', 'text/html; charset=utf-8');
  return r;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request, url, locals, cookies } = context;
  const path = url.pathname;
  const first = path.split('/')[1] ?? '';
  const isAdmin = first === 'admin' || path.startsWith('/api/admin');
  const env = locals.runtime.env;

  if (isAdmin) {
    // Writes must come from our own pages (cookies alone are not proof of intent).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.get('Origin');
      if (origin !== url.origin) return secure(new Response('Bad origin', { status: 403 }), true);
    }
    const open = path === '/admin/login' || path === '/admin/forgot' || path === '/admin/reset' || path === '/admin/lang';
    locals.adminLang = adminLangOf(cookies.get(ADMIN_LANG_COOKIE)?.value, request.headers.get('accept-language'));
    if (!open) {
      const s = await readSession(env.DB, cookies.get(SESSION_COOKIE)?.value);
      const m = s ? await resolveAdminVenue(env.DB, s) : null;
      if (!s || !m) {
        if (path.startsWith('/api/')) return secure(Response.json({ error: 'signed_out' }, { status: 401 }), true);
        return secure(context.redirect('/admin/login?next=' + encodeURIComponent(path + url.search)), true);
      }
      locals.user = { id: s.user_id, email: s.email, name: s.name };
      locals.venueId = m.venueId;
      locals.role = m.role;
      locals.support = m.support;
    }
    let res = secure(await next(), true, path === '/admin/qr' && url.searchParams.has('preview'));
    if (locals.adminLang === 'ru' || locals.adminLang === 'ka') res = await translated(res, locals.adminLang);
    // reset links carry a token in the URL: never send it to another site (same-origin keeps the Origin header our POST check needs)
    if (path === '/admin/reset') res.headers.set('Referrer-Policy', 'same-origin');
    return res;
  }

  // The control room: its own address and sign-in (qm_pid), for users.is_platform only. Never cached, never indexed.
  if (first === 'platform') {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.get('Origin') !== url.origin) {
      return secure(new Response('Bad origin', { status: 403 }), true);
    }
    locals.adminLang = adminLangOf(cookies.get(ADMIN_LANG_COOKIE)?.value, request.headers.get('accept-language'));
    if (path !== '/platform/login') {
      const s = await readSession(env.DB, cookies.get(PLATFORM_COOKIE)?.value);
      if (!s || s.is_platform !== 1) return secure(context.redirect('/platform/login'), true);
      locals.user = { id: s.user_id, email: s.email, name: s.name };
      locals.platform = true;
    }
    let res = secure(await next(), true);
    if (locals.adminLang === 'ru' || locals.adminLang === 'ka') res = await translated(res, locals.adminLang);
    return res;
  }

  // Guest menu pages: edge-cached per language, purged on publish. Theme and front page previews (?theme=, ?home=)
  // are the owner checking a look: rendered fresh, never cached.
  if (request.method === 'GET' && first && !url.searchParams.has('home') && !RESERVED.has(first) && /^\/[a-z0-9-]+\/?$/.test(path)) {
    const key = guestCacheKey(url, request.headers.get('accept-language'));
    const res = key ? await serveCached(key, locals.runtime.ctx, () => next()) : await next();
    return secure(res, false);
  }
  return secure(await next(), false);
});
