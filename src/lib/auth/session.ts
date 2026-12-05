import { sha256Hex } from '../hash';
import type { Db } from '../db/types';

export const SESSION_COOKIE = 'qm_sid';
/** The control room (/platform) signs in separately from the restaurant admin, with its own cookie. */
export const PLATFORM_COOKIE = 'qm_pid';
export const SESSION_DAYS = 30;
export const LOGIN_LIMIT = 5;
export const LOGIN_WINDOW_S = 15 * 60;

export function randomToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function createSession(db: Db, userId: string, venueId: string | null): Promise<{ token: string; expires: Date }> {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.prepare('INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), userId, venueId, expires.toISOString()).run();
  return { token, expires };
}

export async function readSession(db: Db, token: string | undefined) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await db.prepare(
    'SELECT s.user_id, s.venue_id, s.expires_at, u.email, u.name, u.is_platform FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?',
  ).bind(await sha256Hex(token)).first<{ user_id: string; venue_id: string | null; expires_at: string; email: string; name: string; is_platform: number }>();
  if (!row || new Date(row.expires_at) < new Date()) return null;
  return row;
}

export async function destroySession(db: Db, token: string | undefined) {
  if (token) await db.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256Hex(token)).run();
}

/** 5 attempts per 15 minutes per IP. Every attempt counts, so the limit can't be probed. */
export async function loginAllowed(db: Db, ip: string): Promise<boolean> {
  const since = Math.floor(Date.now() / 1000) - LOGIN_WINDOW_S;
  const r = await db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?').bind(ip, since).first<{ n: number }>();
  return (r?.n ?? 0) < LOGIN_LIMIT;
}

export async function recordAttempt(db: Db, ip: string) {
  const now = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare('INSERT INTO login_attempts (ip, at) VALUES (?, ?)').bind(ip, now),
    db.prepare('DELETE FROM login_attempts WHERE at < ?').bind(now - LOGIN_WINDOW_S * 4),
  ]);
}
