import type { APIRoute } from 'astro';
import { ADMIN_LANG_COOKIE } from '../../lib/admin-i18n';

/** Switches the admin panel between Georgian, English and Russian, then goes back to the page the person was on. */
export const GET: APIRoute = ({ url, cookies, redirect }) => {
  const q = url.searchParams.get('to');
  const to = q === 'ru' || q === 'ka' ? q : 'en';
  const next = url.searchParams.get('next') ?? '/admin';
  cookies.set(ADMIN_LANG_COOKIE, to, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', secure: url.protocol === 'https:', httpOnly: false });
  return redirect(/^\/(admin|platform)(\/|$|\?)/.test(next) && !next.startsWith('//') ? next : '/admin', 303);
};
