import type { APIRoute } from 'astro';
import { SESSION_COOKIE, destroySession } from '../../lib/auth/session';

export const POST: APIRoute = async ({ locals, cookies, redirect }) => {
  await destroySession(locals.runtime.env.DB, cookies.get(SESSION_COOKIE)?.value);
  cookies.delete(SESSION_COOKIE, { path: '/' });
  return redirect('/admin/login', 303);
};
