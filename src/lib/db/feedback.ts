/** Guest reviews and waiter calls: what the public endpoints write and what the owner and staff screens read. */
import { newId, randomBase32 } from '../ids';
import { newStaffKey, parseFeatures, type Features } from '../features';
import type { Db } from './types';

export const NOTE_MAX = 1000;
export const CONTACT_MAX = 120;
/** a new call for the same table and kind within this window returns the open one instead */
export const CALL_REPEAT_S = 60;
/** calls older than this leave the staff screen's open list */
export const CALL_ACTIVE_MIN = 30;
/** reviews a venue takes per day before refusing (a guard against a script flooding the list) */
export const REVIEWS_PER_DAY = 500;

export interface PublicVenue { id: string; slug: string; name: string; features: Features }

export async function venueBySlug(db: Db, slug: string): Promise<PublicVenue | null> {
  const v = await db.prepare('SELECT id, slug, name, features_json FROM venues WHERE slug = ?').bind(slug).first<{ id: string; slug: string; name: string; features_json: string }>();
  return v ? { id: v.id, slug: v.slug, name: v.name, features: parseFeatures(v.features_json) } : null;
}

export async function venueByStaffKey(db: Db, key: string): Promise<PublicVenue | null> {
  if (!/^[a-z2-9]{24}$/.test(key)) return null;
  const rows = await db.prepare(`SELECT id, slug, name, features_json FROM venues WHERE features_json LIKE ?`).bind(`%"staffKey":"${key}"%`)
    .all<{ id: string; slug: string; name: string; features_json: string }>();
  for (const v of rows.results) {
    const f = parseFeatures(v.features_json);
    if (f.waiter.staffKey === key) return { id: v.id, slug: v.slug, name: v.name, features: f };
  }
  return null;
}

/** A table that can call a waiter: one of this venue's codes, not deleted, not the venue-wide code. */
export async function tableByCode(db: Db, venueId: string, code: string): Promise<{ id: string; label: string } | null> {
  if (!/^[a-z2-9]{7}$/.test(code)) return null;
  const t = await db.prepare(`SELECT id, label FROM tables WHERE short_code = ? AND venue_id = ? AND deleted_at IS NULL AND label != ''`)
    .bind(code, venueId).first<{ id: string; label: string }>();
  return t ?? null;
}

/* ---------- settings ---------- */

export async function saveFeatures(db: Db, venueId: string, f: Features): Promise<void> {
  await db.prepare('UPDATE venues SET features_json = ? WHERE id = ?').bind(JSON.stringify(f), venueId).run();
}
export async function getFeatures(db: Db, venueId: string): Promise<Features> {
  const v = await db.prepare('SELECT features_json FROM venues WHERE id = ?').bind(venueId).first<{ features_json: string }>();
  return parseFeatures(v?.features_json);
}
/** Turning waiter calls on gives the venue a staff link; asking for a new one makes the old link stop working. */
export function withStaffKey(f: Features, renew = false): Features {
  return { ...f, waiter: { ...f.waiter, staffKey: renew || !f.waiter.staffKey ? newStaffKey() : f.waiter.staffKey } };
}

/* ---------- reviews ---------- */

const clip = (s: unknown, max: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function createReview(db: Db, venueId: string, input: { stars: number; lang?: string; tableId?: string | null }): Promise<{ id: string; key: string } | null> {
  const stars = Math.round(Number(input.stars));
  if (!(stars >= 1 && stars <= 5)) return null;
  const today = await db.prepare(`SELECT COUNT(*) AS n FROM reviews WHERE venue_id = ? AND created_at >= ?`).bind(venueId, new Date(Date.now() - 86400_000).toISOString()).first<{ n: number }>();
  if ((today?.n ?? 0) >= REVIEWS_PER_DAY) return null;
  const id = newId('r_'); const key = randomBase32(20);
  await db.prepare('INSERT INTO reviews (id, venue_id, table_id, stars, lang, edit_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, venueId, input.tableId ?? null, stars, clip(input.lang, 5), key, new Date().toISOString()).run();
  return { id, key };
}

/** The note and contact after the stars; within a day of the tap, with the key the tap returned. Stars may change too. */
export async function addReviewNote(db: Db, venueId: string, id: string, key: string, input: { note?: string | undefined; contact?: string | undefined; stars?: number | undefined }): Promise<boolean> {
  const r = await db.prepare('SELECT edit_key, created_at FROM reviews WHERE id = ? AND venue_id = ?').bind(id, venueId).first<{ edit_key: string; created_at: string }>();
  if (!r || !key || r.edit_key !== key || Date.now() - new Date(r.created_at).getTime() > 86400_000) return false;
  const stars = Math.round(Number(input.stars));
  // only what was sent changes: a guest changing their stars keeps the note they wrote
  const note = input.note === undefined ? null : clip(input.note, NOTE_MAX);
  const contact = input.contact === undefined ? null : clip(input.contact, CONTACT_MAX);
  await db.prepare(`UPDATE reviews SET note = COALESCE(?, note), contact = COALESCE(?, contact), stars = CASE WHEN ? BETWEEN 1 AND 5 THEN ? ELSE stars END,
                    read_at = CASE WHEN ? IS NULL AND ? IS NULL THEN read_at ELSE NULL END WHERE id = ?`)
    .bind(note, contact, stars || 0, stars || 0, note, contact, id).run();
  return true;
}

export interface ReviewRow { id: string; stars: number; note: string; contact: string; lang: string; createdAt: string; readAt: string | null; table: string | null }
export async function listReviews(db: Db, venueId: string, opts: { notesOnly?: boolean; limit?: number } = {}): Promise<ReviewRow[]> {
  const rows = await db.prepare(
    `SELECT r.id, r.stars, r.note, r.contact, r.lang, r.created_at, r.read_at, t.label AS tbl FROM reviews r LEFT JOIN tables t ON t.id = r.table_id
      WHERE r.venue_id = ? ${opts.notesOnly ? "AND (r.note != '' OR r.contact != '')" : ''} ORDER BY r.created_at DESC LIMIT ?`,
  ).bind(venueId, opts.limit ?? 100).all<{ id: string; stars: number; note: string; contact: string; lang: string; created_at: string; read_at: string | null; tbl: string | null }>();
  return rows.results.map((r) => ({ id: r.id, stars: r.stars, note: r.note, contact: r.contact, lang: r.lang, createdAt: r.created_at, readAt: r.read_at, table: r.tbl || null }));
}

export interface ReviewStats { count: number; average: number | null; byStars: [number, number, number, number, number]; unread: number }
/** Ratings in the last `days` days, and notes nobody has opened yet. */
export async function reviewStats(db: Db, venueId: string, days = 30): Promise<ReviewStats> {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const [rows, unread] = await Promise.all([
    db.prepare('SELECT stars, COUNT(*) AS n FROM reviews WHERE venue_id = ? AND created_at >= ? GROUP BY stars').bind(venueId, since).all<{ stars: number; n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM reviews WHERE venue_id = ? AND read_at IS NULL AND (note != '' OR contact != '')`).bind(venueId).first<{ n: number }>(),
  ]);
  const byStars: ReviewStats['byStars'] = [0, 0, 0, 0, 0];
  let sum = 0, count = 0;
  for (const r of rows.results) { byStars[r.stars - 1] = r.n; sum += r.stars * r.n; count += r.n; }
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, byStars, unread: unread?.n ?? 0 };
}
export async function markReviewsRead(db: Db, venueId: string): Promise<void> {
  await db.prepare('UPDATE reviews SET read_at = ? WHERE venue_id = ? AND read_at IS NULL').bind(new Date().toISOString(), venueId).run();
}

/* ---------- waiter calls ---------- */

export type CallKind = 'waiter' | 'bill_card' | 'bill_cash';
export type CallStatus = 'open' | 'seen' | 'done' | 'cancelled';
export const isCallKind = (s: string): s is CallKind => s === 'waiter' || s === 'bill_card' || s === 'bill_cash';

/** A guest's call. The same table asking for the same thing again within a minute gets the call it already has. */
export async function createCall(db: Db, venueId: string, tableId: string, kind: CallKind): Promise<{ id: string; key: string; status: CallStatus; repeat: boolean }> {
  const since = new Date(Date.now() - CALL_REPEAT_S * 1000).toISOString();
  const open = await db.prepare(`SELECT id, guest_key, status FROM waiter_calls WHERE venue_id = ? AND table_id = ? AND kind = ? AND status IN ('open','seen') AND created_at >= ? ORDER BY created_at DESC LIMIT 1`)
    .bind(venueId, tableId, kind, since).first<{ id: string; guest_key: string; status: CallStatus }>();
  if (open) return { id: open.id, key: open.guest_key, status: open.status, repeat: true };
  const id = newId('w_'); const key = randomBase32(20); const now = new Date().toISOString();
  await db.prepare('INSERT INTO waiter_calls (id, venue_id, table_id, kind, status, guest_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, venueId, tableId, kind, 'open', key, now, now).run();
  return { id, key, status: 'open', repeat: false };
}

export async function guestCallStatus(db: Db, venueId: string, id: string, key: string): Promise<CallStatus | null> {
  const r = await db.prepare('SELECT status, guest_key FROM waiter_calls WHERE id = ? AND venue_id = ?').bind(id, venueId).first<{ status: CallStatus; guest_key: string }>();
  return r && key && r.guest_key === key ? r.status : null;
}
export async function cancelCall(db: Db, venueId: string, id: string, key: string): Promise<boolean> {
  if (!(await guestCallStatus(db, venueId, id, key))) return false;
  await db.prepare(`UPDATE waiter_calls SET status = 'cancelled', updated_at = ? WHERE id = ? AND venue_id = ? AND status IN ('open','seen')`).bind(new Date().toISOString(), id, venueId).run();
  return true;
}

/** Staff moves a call on: open → seen ("On my way") → done. */
export async function setCallStatus(db: Db, venueId: string, id: string, status: 'seen' | 'done'): Promise<boolean> {
  const from = status === 'seen' ? "('open')" : "('open','seen')";
  const r = await db.prepare(`SELECT id FROM waiter_calls WHERE id = ? AND venue_id = ? AND status IN ${from}`).bind(id, venueId).first();
  if (!r) return false;
  await db.prepare('UPDATE waiter_calls SET status = ?, updated_at = ? WHERE id = ? AND venue_id = ?').bind(status, new Date().toISOString(), id, venueId).run();
  return true;
}

export interface CallRow { id: string; table: string; kind: CallKind; status: CallStatus; createdAt: string; updatedAt: string }
/** Open and seen calls from the last half hour, oldest first, and the last few finished ones. */
export async function listCalls(db: Db, venueId: string): Promise<{ active: CallRow[]; recent: CallRow[] }> {
  const since = new Date(Date.now() - CALL_ACTIVE_MIN * 60_000).toISOString();
  const map = (r: { id: string; label: string; kind: CallKind; status: CallStatus; created_at: string; updated_at: string }): CallRow =>
    ({ id: r.id, table: r.label, kind: r.kind, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at });
  const [a, d] = await Promise.all([
    db.prepare(`SELECT c.id, t.label, c.kind, c.status, c.created_at, c.updated_at FROM waiter_calls c JOIN tables t ON t.id = c.table_id
                 WHERE c.venue_id = ? AND c.status IN ('open','seen') AND c.created_at >= ? ORDER BY c.created_at`).bind(venueId, since).all(),
    db.prepare(`SELECT c.id, t.label, c.kind, c.status, c.created_at, c.updated_at FROM waiter_calls c JOIN tables t ON t.id = c.table_id
                 WHERE c.venue_id = ? AND c.status IN ('done','cancelled') AND c.updated_at >= ? ORDER BY c.updated_at DESC LIMIT 8`).bind(venueId, since).all(),
  ]);
  return { active: (a.results as never[]).map(map), recent: (d.results as never[]).map(map) };
}

/** Count one Google call for this month; false (nothing counted) when this venue's or all venues' monthly limit is reached. */
export async function takeGoogleCall(db: Db, venueId: string, month: string, cap: number, total: number): Promise<boolean> {
  if (cap <= 0 || total <= 0) return false;
  const all = await db.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM google_calls WHERE month = ?').bind(month).first<{ n: number }>();
  if ((all?.n ?? 0) >= total) return false;
  const r = await db.prepare(
    `INSERT INTO google_calls (venue_id, month, n) VALUES (?1, ?2, 1)
     ON CONFLICT (venue_id, month) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n`,
  ).bind(venueId, month, cap).first<{ n: number }>();
  return !!r;
}
export async function googleCalls(db: Db, venueId: string, month: string): Promise<number> {
  const r = await db.prepare('SELECT n FROM google_calls WHERE venue_id = ? AND month = ?').bind(venueId, month).first<{ n: number }>();
  return r?.n ?? 0;
}
