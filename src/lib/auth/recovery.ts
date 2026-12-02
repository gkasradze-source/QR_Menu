/**
 * Forgot-password links. The token is emailed; only its SHA-256 is stored. A link works once, for RESET_MINUTES,
 * and only the newest link for a user works. Using one signs the user out everywhere.
 */
import { sha256Hex } from '../hash';
import type { Db } from '../db/types';
import { hashPassword } from './password';
import { randomToken } from './session';
import { checkNew, type PasswordResult } from './account';

export const RESET_MINUTES = 60;

const TOKEN_RE = /^[0-9a-f]{64}$/;

/**
 * Makes a reset link token for this email, or null when no account with a team uses it.
 * Callers must answer the same way either way, so the page can't be used to find accounts.
 */
export async function createResetToken(db: Db, email: string, now = new Date()): Promise<{ token: string; userId: string; email: string } | null> {
  const u = await db.prepare(
    'SELECT u.id, u.email FROM users u WHERE u.email = ? AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id)',
  ).bind(email.trim().toLowerCase()).first<{ id: string; email: string }>();
  if (!u) return null;
  const token = randomToken();
  const expires = new Date(now.getTime() + RESET_MINUTES * 60_000).toISOString();
  await db.batch([
    db.prepare('DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?').bind(u.id, now.toISOString()),
    db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256Hex(token), u.id, expires),
  ]);
  return { token, userId: u.id, email: u.email };
}

/** The account a link belongs to, if the link is still good. */
export async function checkResetToken(db: Db, token: string | null | undefined, now = new Date()): Promise<{ userId: string; email: string } | null> {
  if (!token || !TOKEN_RE.test(token)) return null;
  const r = await db.prepare(
    `SELECT r.user_id, r.expires_at, r.used_at, u.email FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ?`,
  ).bind(await sha256Hex(token)).first<{ user_id: string; expires_at: string; used_at: string | null; email: string }>();
  if (!r || r.used_at || new Date(r.expires_at) <= now) return null;
  return { userId: r.user_id, email: r.email };
}

/** Sets the new password from a good link, spends the link and signs the user out everywhere. */
export async function resetWithToken(db: Db, token: string, next: string, confirm: string, now = new Date()): Promise<PasswordResult & { userId?: string }> {
  const r = await checkResetToken(db, token, now);
  if (!r) return { ok: false, error: 'This link has expired or was already used. Ask for a new one.' };
  const bad = checkNew(next, confirm);
  if (bad) return { ok: false, error: bad };
  const hash = await sha256Hex(token);
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(next), r.userId),
    db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ?').bind(now.toISOString(), hash),
    db.prepare('DELETE FROM password_resets WHERE user_id = ? AND token_hash != ?').bind(r.userId, hash),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(r.userId),
  ]);
  return { ok: true, userId: r.userId };
}

export function resetEmail(link: string): { subject: string; text: string; html: string } {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const subject = 'Reset your QR menu password';
  const text = `Someone asked to reset the password for your QR menu account.\n\nSet a new password here (the link works once, for ${RESET_MINUTES} minutes):\n${link}\n\nIf this wasn't you, ignore this email: your password stays the same.`;
  const html = `<div style="font:16px/1.5 system-ui,sans-serif;color:#111;max-width:480px">
<p>Someone asked to reset the password for your QR menu account.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Set a new password</a></p>
<p style="color:#555;font-size:14px">The link works once, for ${RESET_MINUTES} minutes. If this wasn't you, ignore this email: your password stays the same.</p>
</div>`;
  return { subject, text, html };
}
