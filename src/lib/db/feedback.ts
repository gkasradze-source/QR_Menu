/** Guest reviews: what the public endpoints write and what the owner's screens read. */
import { newId, randomBase32 } from '../ids';
import { parseFeatures, type Features } from '../features';
import type { Db } from './types';

export const NOTE_MAX = 1000;
export const CONTACT_MAX = 120;
/** reviews a venue takes per day before refusing (a guard against a script flooding the list) */
export const REVIEWS_PER_DAY = 500;

export interface PublicVenue { id: string; slug: string; name: string; features: Features }

export async function venueBySlug(db: Db, slug: string): Promise<PublicVenue | null> {
  const v = await db.prepare('SELECT id, slug, name, features_json FROM venues WHERE slug = ?').bind(slug).first<{ id: string; slug: string; name: string; features_json: string }>();
  return v ? { id: v.id, slug: v.slug, name: v.name, features: parseFeatures(v.features_json) } : null;
}

/* ---------- settings ---------- */

export async function saveFeatures(db: Db, venueId: string, f: Features): Promise<void> {
  await db.prepare('UPDATE venues SET features_json = ? WHERE id = ?').bind(JSON.stringify(f), venueId).run();
}
export async function getFeatures(db: Db, venueId: string): Promise<Features> {
  const v = await db.prepare('SELECT features_json FROM venues WHERE id = ?').bind(venueId).first<{ features_json: string }>();
  return parseFeatures(v?.features_json);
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
