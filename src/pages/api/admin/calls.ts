import type { APIRoute } from 'astro';
import { ctx, json } from '../../../lib/http/admin';
import { listCalls, setCallStatus } from '../../../lib/db/feedback';

/** The Calls screen inside the admin: the same list the staff link shows. */
export const GET: APIRoute = async ({ locals }) => {
  const { db, venueId } = ctx(locals);
  return json(await listCalls(db, venueId));
};

export const POST: APIRoute = async ({ locals, request }) => {
  const { db, venueId } = ctx(locals);
  const b = (await request.json().catch(() => ({}))) as { id?: string; status?: string };
  if (typeof b.id !== 'string' || (b.status !== 'seen' && b.status !== 'done')) return json({ error: 'bad_request' }, 400);
  return json({ ok: await setCallStatus(db, venueId, b.id, b.status) });
};
