import type { APIRoute } from 'astro';
import { json } from '../../../../lib/http/admin';
import {
  addReviewNote, cancelCall, createCall, createReview, guestCallStatus, isCallKind, tableByCode, takeGoogleCall, venueBySlug,
} from '../../../../lib/db/feedback';
import { googleLimits, monthKey, placeDetails } from '../../../../lib/places';
import { ALL_LANGS, type GuestLang } from '../../../../lib/langs';
import type { Db } from '../../../../lib/db/types';

/**
 * What the guest page sends: a rating and its note, a waiter call and its status. Anonymous by design: no
 * account, no IP or device id stored. Writes must come from our own page, and stay small.
 */
async function body(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > 4096) return null;
  const text = await request.text();
  if (text.length > 4096) return null;
  try { const b = JSON.parse(text); return b && typeof b === 'object' ? b : null; } catch { return null; }
}
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export const GET: APIRoute = async ({ params, locals, url }) => {
  const db = locals.runtime.env.DB as unknown as Db;
  const v = await venueBySlug(db, params.venue ?? '');
  if (!v) return json({ error: 'not_found' }, 404);
  if (params.action === 'table') {
    if (!v.features.waiter.on) return json({ error: 'off' }, 404);
    const t = await tableByCode(db, v.id, url.searchParams.get('code') ?? '');
    return t ? json({ label: t.label, bill: v.features.waiter.bill }) : json({ error: 'not_found' }, 404);
  }
  if (params.action === 'google') {
    // Google rating and reviews, fetched live for the guest who scrolled to them (Google allows no copies).
    // Past the monthly limits (per venue and in all; set for the whole platform), or without a key, the guest gets only the link to the place on Google.
    const g = v.features.gplace;
    if (!g.on || !g.placeId) return json({ error: 'off' }, 404);
    const link = `https://www.google.com/maps/place/?q=place_id:${g.placeId}`;
    const env = locals.runtime.env;
    const key = env.GOOGLE_PLACES_API_KEY;
    if (!key) return json({ link });
    const l = url.searchParams.get('lang') ?? '';
    const lang: GuestLang = (ALL_LANGS as readonly string[]).includes(l) ? (l as GuestLang) : 'en';
    const lim = googleLimits(env);
    if (!(await takeGoogleCall(db, v.id, monthKey(), lim.venue, lim.total))) return json({ link });
    try {
      const p = await placeDetails(key, g.placeId, lang, env.PLACES_API_BASE || undefined);
      return json({ ...p, url: p.url || link });
    } catch {
      return json({ link });
    }
  }
  if (params.action === 'call') {
    const s = await guestCallStatus(db, v.id, url.searchParams.get('id') ?? '', url.searchParams.get('key') ?? '');
    return s ? json({ status: s }) : json({ error: 'not_found' }, 404);
  }
  return json({ error: 'not_found' }, 404);
};

export const POST: APIRoute = async ({ params, locals, request, url }) => {
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'bad_origin' }, 403);
  const db = locals.runtime.env.DB as unknown as Db;
  const v = await venueBySlug(db, params.venue ?? '');
  if (!v) return json({ error: 'not_found' }, 404);
  const b = await body(request);
  if (!b) return json({ error: 'bad_request' }, 400);

  switch (params.action) {
    case 'review': {
      if (!v.features.reviews.on) return json({ error: 'off' }, 404);
      const table = str(b.table) ? await tableByCode(db, v.id, str(b.table)) : null;
      const r = await createReview(db, v.id, { stars: Number(b.stars), lang: str(b.lang), tableId: table?.id ?? null });
      return r ? json({ ...r, google: v.features.reviews.google }) : json({ error: 'refused' }, 429);
    }
    case 'review-note': {
      const ok = await addReviewNote(db, v.id, str(b.id), str(b.key), { note: typeof b.note === 'string' ? b.note : undefined, contact: typeof b.contact === 'string' ? b.contact : undefined, stars: Number(b.stars) || undefined });
      return ok ? json({ ok }) : json({ error: 'not_found' }, 404);
    }
    case 'call': {
      if (!v.features.waiter.on) return json({ error: 'off' }, 404);
      const kind = str(b.kind);
      if (!isCallKind(kind) || (kind !== 'waiter' && !v.features.waiter.bill)) return json({ error: 'bad_request' }, 400);
      const t = await tableByCode(db, v.id, str(b.table));
      if (!t) return json({ error: 'no_table' }, 404);
      return json(await createCall(db, v.id, t.id, kind));
    }
    case 'call-cancel': {
      const ok = await cancelCall(db, v.id, str(b.id), str(b.key));
      return ok ? json({ ok }) : json({ error: 'not_found' }, 404);
    }
  }
  return json({ error: 'not_found' }, 404);
};
