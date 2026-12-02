/** Password changes: a user proves the current password, or an owner sets one for a teammate. Emailed links: recovery.ts. */
import { sha256Hex } from '../hash';
import type { Db } from '../db/types';
import { hashPassword, verifyPassword } from './password';

export const MIN_PASSWORD = 10;

export type PasswordResult = { ok: true } | { ok: false; error: string; wrongCurrent?: true };

export function checkNew(next: string, confirm: string | null): string | null {
  if (next.length < MIN_PASSWORD) return `The new password needs at least ${MIN_PASSWORD} characters.`;
  if (next.length > 200) return 'That password is too long.';
  if (confirm !== null && next !== confirm) return 'The two new passwords don’t match.';
  return null;
}

/** The signed-in user changes their own password. Every other session of theirs is signed out; this one stays. */
export async function changeOwnPassword(db: Db, userId: string, currentToken: string | undefined, current: string, next: string, confirm: string): Promise<PasswordResult> {
  const u = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(userId).first<{ password_hash: string }>();
  if (!u || !(await verifyPassword(current, u.password_hash))) return { ok: false, error: 'Your current password is not right.', wrongCurrent: true };
  const bad = checkNew(next, confirm);
  if (bad) return { ok: false, error: bad };
  if (next === current) return { ok: false, error: 'Choose a password different from the current one.' };
  const keep = currentToken ? await sha256Hex(currentToken) : '';
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(next), userId),
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id_hash != ?').bind(userId, keep),
  ]);
  return { ok: true };
}

/**
 * An owner sets a new password for a teammate who forgot theirs. Accounts can belong to several venues, so this is
 * refused when the teammate also has access to a venue this owner doesn't own: that venue's owner must do it.
 * All of the teammate's sessions are signed out.
 */
/** The venue's first owner. Only they can remove another owner or set another owner's password, so a co-owner
 *  (or a temporary login) can never lock the real owner out. */
export async function primaryOwnerId(db: Db, venueId: string): Promise<string | null> {
  const r = await db.prepare(`SELECT user_id FROM memberships WHERE venue_id = ? AND role = 'owner' ORDER BY created_at, rowid LIMIT 1`)
    .bind(venueId).first<{ user_id: string }>();
  return r?.user_id ?? null;
}

/** Why `actorId` may not remove or reset `targetId`, or null when they may. */
export async function teamGuard(db: Db, venueId: string, actorId: string, targetId: string): Promise<string | null> {
  const target = await db.prepare('SELECT role FROM memberships WHERE user_id = ? AND venue_id = ?').bind(targetId, venueId).first<{ role: string }>();
  if (!target) return 'That person is not on this team.';
  if (target.role !== 'owner') return null;
  const primary = await primaryOwnerId(db, venueId);
  if (targetId === primary) return 'This is the main owner of the restaurant. Only they can change their own login.';
  if (actorId !== primary) return 'Only the main owner can remove another owner or set their password.';
  return null;
}

export async function ownerSetsPassword(db: Db, venueId: string, ownerId: string, targetId: string, next: string): Promise<PasswordResult> {
  if (targetId === ownerId) return { ok: false, error: 'Change your own password under Your account.' };
  const owner = await db.prepare(`SELECT 1 AS ok FROM memberships WHERE user_id = ? AND venue_id = ? AND role = 'owner'`).bind(ownerId, venueId).first();
  if (!owner) return { ok: false, error: 'Only an owner can set a teammate’s password.' };
  const member = await db.prepare('SELECT 1 AS ok FROM memberships WHERE user_id = ? AND venue_id = ?').bind(targetId, venueId).first();
  if (!member) return { ok: false, error: 'That person is not on this team.' };
  const guard = await teamGuard(db, venueId, ownerId, targetId);
  if (guard) return { ok: false, error: guard };
  const elsewhere = await db.prepare(
    `SELECT COUNT(*) AS n FROM memberships m WHERE m.user_id = ? AND m.venue_id != ?
       AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.user_id = ? AND o.venue_id = m.venue_id AND o.role = 'owner')`,
  ).bind(targetId, venueId, ownerId).first<{ n: number }>();
  if ((elsewhere?.n ?? 0) > 0) return { ok: false, error: 'This person also works with another restaurant, so only they can change their password.' };
  const bad = checkNew(next, null);
  if (bad) return { ok: false, error: bad };
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(next), targetId),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId),
  ]);
  return { ok: true };
}
