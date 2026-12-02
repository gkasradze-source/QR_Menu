import type { Db } from '../db/types';
import { purgeVenue } from './cache';

type Locals = App.Locals;

/** Context every admin handler needs. The venue always comes from the session's membership. */
export function ctx(locals: Locals) {
  if (!locals.user || !locals.venueId) throw new Error('not_signed_in');
  return { db: locals.runtime.env.DB as unknown as Db, media: locals.runtime.env.MEDIA, env: locals.runtime.env, venueId: locals.venueId, userId: locals.user.id, role: locals.role ?? 'editor' };
}

/** Guests see admin changes at once: drop the cached guest pages for this venue. */
export async function published(locals: Locals, origin: string): Promise<void> {
  const db = locals.runtime.env.DB;
  const v = await db.prepare('SELECT slug FROM venues WHERE id = ?').bind(locals.venueId ?? '').first<{ slug: string }>();
  if (v) {
    const p = purgeVenue(origin, v.slug, locals.runtime.env);
    locals.runtime.ctx.waitUntil(p);
    await p;
  }
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
