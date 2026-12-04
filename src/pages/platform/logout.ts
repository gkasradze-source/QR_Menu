import type { APIRoute } from 'astro';
import { PLATFORM_COOKIE, destroySession } from '../../lib/auth/session';

export const POST: APIRoute = async ({ locals, cookies, redirect }) => {
  await destroySession(locals.runtime.env.DB, cookies.get(PLATFORM_COOKIE)?.value);
  cookies.delete(PLATFORM_COOKIE, { path: '/' });
  return redirect('/platform/login', 303);
};
