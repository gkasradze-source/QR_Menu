import type { Db } from '../db/types';
import { purgeVenue } from './cache';
import { machineTranslate } from '../translate';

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
    // purgeVenue never throws, so a cache hiccup can't turn a saved change into an error page
    await purgeVenue(origin, v.slug, locals.runtime.env);
  }
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

/** After a save or an import: machine-translates what changed in the background, then refreshes the guest pages.
 *  Does nothing without the ANTHROPIC_API_KEY secret. */
export function translateLater(locals: Locals, origin: string, only?: { items?: string[]; categories?: string[] }): void {
  const env = locals.runtime.env;
  if (!env.ANTHROPIC_API_KEY || !locals.venueId) return;
  const db = env.DB as unknown as Db;
  locals.runtime.ctx.waitUntil(
    machineTranslate(db, env, locals.venueId, only)
      .then((r) => (r.done ? published(locals, origin) : undefined))
      .catch((e) => console.warn('translateLater', (e as Error).message)),
  );
}
