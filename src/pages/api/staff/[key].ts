import type { APIRoute } from 'astro';
import { json } from '../../../lib/http/admin';
import { listCalls, setCallStatus, venueByStaffKey } from '../../../lib/db/feedback';
import type { Db } from '../../../lib/db/types';

/** The staff link: whoever holds it sees this venue's waiter calls and can mark them, without an account. */
export const GET: APIRoute = async ({ params, locals }) => {
  const db = locals.runtime.env.DB as unknown as Db;
  const v = await venueByStaffKey(db, params.key ?? '');
  if (!v || !v.features.waiter.on) return json({ error: 'not_found' }, 404);
  return json(await listCalls(db, v.id));
};

export const POST: APIRoute = async ({ params, locals, request, url }) => {
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'bad_origin' }, 403);
  const db = locals.runtime.env.DB as unknown as Db;
  const v = await venueByStaffKey(db, params.key ?? '');
  if (!v || !v.features.waiter.on) return json({ error: 'not_found' }, 404);
  const b = (await request.json().catch(() => ({}))) as { id?: string; status?: string };
  if (typeof b.id !== 'string' || (b.status !== 'seen' && b.status !== 'done')) return json({ error: 'bad_request' }, 400);
  return json({ ok: await setCallStatus(db, v.id, b.id, b.status) });
};
