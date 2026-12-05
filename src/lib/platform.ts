/** The control room: what the platform owner sees and does across every restaurant. Only for users.is_platform = 1. */
import { audit } from './db/admin';
import type { Db } from './db/types';
import { hashPassword, verifyPassword } from './auth/password';
import { newId, randomBase32 } from './ids';

export const PLANS = ['Pilot (free)', 'Local', 'Tourist', 'Resort'] as const;
export const RESERVED_SLUGS = new Set(['admin', 'api', 'media', 't', 'assets', 'staff', 'fonts', 'sw.js', 'favicon.svg', '_astro', 'robots.txt', 'help', 'platform']);

/** Today in Georgia (UTC+4), as YYYY-MM-DD. */
export const georgiaDay = (now = Date.now()) => new Date(now + 4 * 3600_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);

const LATIN: Record<string, string> = {
  ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's', ტ: 't',
  უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's',
  т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
/** A web address from a restaurant's name, in any of the menu's scripts: "ხინკლის სახლი" → "khinklis-sakhli". */
export function slugify(name: string): string {
  const s = [...name.toLowerCase()].map((c) => LATIN[c] ?? c).join('')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 40).replace(/-+$/, '');
}

/** A first password that reads aloud over the phone without mix-ups (no l/1/o/0), in groups of four. */
export const firstPassword = () => randomBase32(12).replace(/(.{4})(?=.)/g, '$1-');

export type PaidState = 'none' | 'overdue' | 'soon' | 'ok';
/** Overdue once the paid-until day is past; due soon within 14 days. */
export function paidState(paidUntil: string | null, today = georgiaDay()): PaidState {
  if (!paidUntil) return 'none';
  if (paidUntil < today) return 'overdue';
  if (paidUntil <= addDays(today, 14)) return 'soon';
  return 'ok';
}

export interface Client {
  id: string; slug: string; name: string; status: 'active' | 'paused'; plan: string; paidUntil: string | null; paid: PaidState;
  contact: string; note: string; createdAt: string; menuUpdatedAt: string | null;
  ownerEmail: string | null; team: number; dishes: number; scansMonth: number; lastActivity: string | null;
}

interface ClientRow {
  id: string; slug: string; name: string; status: string; plan: string; paid_until: string | null; contact: string; client_note: string;
  created_at: string; menu_updated_at: string | null; owner_email: string | null; team: number; dishes: number; scans: number; last_activity: string | null;
}

const CLIENT_SQL = `SELECT v.id, v.slug, v.name, v.status, v.plan, v.paid_until, v.contact, v.client_note, v.created_at, v.menu_updated_at,
  (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.venue_id = v.id AND m.role = 'owner' ORDER BY m.created_at, m.rowid LIMIT 1) AS owner_email,
  (SELECT COUNT(*) FROM memberships m WHERE m.venue_id = v.id) AS team,
  (SELECT COUNT(*) FROM items i WHERE i.venue_id = v.id AND i.is_archived = 0) AS dishes,
  (SELECT COUNT(*) FROM scan_events s WHERE s.venue_id = v.id AND s.day >= ?) AS scans,
  (SELECT MAX(a.at) FROM audit_log a WHERE a.venue_id = v.id AND a.action NOT LIKE 'support.%' AND a.action NOT LIKE 'client.%') AS last_activity
  FROM venues v`;

function toClient(r: ClientRow, today: string): Client {
  return {
    id: r.id, slug: r.slug, name: r.name, status: r.status === 'paused' ? 'paused' : 'active', plan: r.plan, paidUntil: r.paid_until,
    paid: paidState(r.paid_until, today), contact: r.contact, note: r.client_note, createdAt: r.created_at, menuUpdatedAt: r.menu_updated_at,
    ownerEmail: r.owner_email, team: r.team, dishes: r.dishes, scansMonth: r.scans, lastActivity: r.last_activity,
  };
}

/** Every restaurant, the ones needing attention first: overdue, then due soon, then by name. */
export async function listClients(db: Db, today = georgiaDay()): Promise<Client[]> {
  const rows = (await db.prepare(CLIENT_SQL + ' ORDER BY v.name COLLATE NOCASE').bind(today.slice(0, 8) + '01').all<ClientRow>()).results;
  const rank: Record<PaidState, number> = { overdue: 0, soon: 1, none: 2, ok: 3 };
  return rows.map((r) => toClient(r, today)).sort((a, b) => (a.status === b.status ? 0 : a.status === 'paused' ? 1 : -1) || rank[a.paid] - rank[b.paid]);
}

export async function getClient(db: Db, id: string, today = georgiaDay()): Promise<Client | null> {
  const r = await db.prepare(CLIENT_SQL + ' WHERE v.id = ?').bind(today.slice(0, 8) + '01', id).first<ClientRow>();
  return r ? toClient(r, today) : null;
}

/** Why a web address can't be used, or null. `venueId` may reuse one of its own earlier addresses. */
export async function slugProblem(db: Db, slug: string, venueId: string | null): Promise<string | null> {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug) || slug.length < 2) return 'The web address can use small Latin letters, numbers and dashes (2 to 40).';
  if (RESERVED_SLUGS.has(slug)) return 'That web address is reserved. Choose another.';
  if (await db.prepare('SELECT 1 AS x FROM venues WHERE slug = ? AND id != ?').bind(slug, venueId ?? '').first()) return 'Another restaurant already uses that web address.';
  if (await db.prepare('SELECT 1 AS x FROM venue_old_slugs WHERE slug = ? AND venue_id != ?').bind(slug, venueId ?? '').first()) return 'Another restaurant used that web address before, so it still forwards there. Choose another.';
  return null;
}

/** A new web address. The old one keeps forwarding guests to the new one; printed QR codes are not affected.
 *  Returns the old address (so the caller can drop its cached pages), or an error. */
export async function changeSlug(db: Db, actorId: string, id: string, raw: string): Promise<{ ok: true; old: string; slug: string } | { ok: false; error: string }> {
  const slug = raw.trim().toLowerCase();
  const v = await db.prepare('SELECT slug FROM venues WHERE id = ?').bind(id).first<{ slug: string }>();
  if (!v) return { ok: false, error: 'That restaurant doesn’t exist.' };
  if (slug === v.slug) return { ok: true, old: v.slug, slug };
  const bad = await slugProblem(db, slug, id);
  if (bad) return { ok: false, error: bad };
  await db.batch([
    db.prepare('DELETE FROM venue_old_slugs WHERE slug = ?').bind(slug),
    db.prepare('INSERT OR REPLACE INTO venue_old_slugs (slug, venue_id) VALUES (?, ?)').bind(v.slug, id),
    db.prepare('UPDATE venues SET slug = ? WHERE id = ?').bind(slug, id),
    audit(db, id, actorId, 'client.slug', 'venue', id, { from: v.slug, to: slug }),
  ]);
  return { ok: true, old: v.slug, slug };
}

/** Every table that holds a restaurant's rows, children before parents (tests check none is missed). */
export const VENUE_TABLES = [
  'item_tags', 'item_allergens', 'item_prices', 'item_translations', 'category_translations', 'reviews', 'scan_events', 'google_calls',
  'tables', 'items', 'categories', 'import_profiles', 'snapshots', 'sync_runs', 'venue_sizes', 'venue_old_slugs', 'sessions', 'memberships', 'audit_log',
] as const;

/**
 * Deletes a restaurant for good: its menu, photos' links, history, QR codes and the logins that belong to no other
 * restaurant. Only when `confirmName` is its exact name. A record of the deletion stays in the audit log.
 * Returns its slug and id (to drop cached pages and stored menu snapshots), or an error.
 */
export async function deleteClient(db: Db, actorId: string, id: string, confirmName: string): Promise<{ ok: true; slug: string; name: string } | { ok: false; error: string }> {
  const v = await db.prepare('SELECT slug, name FROM venues WHERE id = ?').bind(id).first<{ slug: string; name: string }>();
  if (!v) return { ok: false, error: 'That restaurant doesn’t exist.' };
  if (confirmName.trim() !== v.name.trim()) return { ok: false, error: 'Type the restaurant’s name exactly as shown to delete it.' };
  const loners = (await db.prepare(`SELECT u.id FROM users u JOIN memberships m ON m.user_id = u.id AND m.venue_id = ?
      WHERE u.is_platform = 0 AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.user_id = u.id AND o.venue_id != ?)`).bind(id, id).all<{ id: string }>()).results;
  await db.batch([
    ...VENUE_TABLES.map((t) => db.prepare(`DELETE FROM ${t} WHERE venue_id = ?`).bind(id)),
    ...loners.map((u) => db.prepare('DELETE FROM users WHERE id = ?').bind(u.id)),
    db.prepare('DELETE FROM venues WHERE id = ?').bind(id),
    audit(db, id, actorId, 'client.delete', 'venue', id, { slug: v.slug, name: v.name, logins: loners.length }),
  ]);
  return { ok: true, slug: v.slug, name: v.name };
}

/** The current address for an old one, or null. */
export async function currentSlug(db: Db, old: string): Promise<string | null> {
  const r = await db.prepare('SELECT v.slug FROM venue_old_slugs o JOIN venues v ON v.id = o.venue_id WHERE o.slug = ?').bind(old).first<{ slug: string }>();
  return r?.slug ?? null;
}

export interface NewClient { name: string; slug: string; lang: string; ownerEmail: string; ownerName: string; plan: string; paidUntil: string; contact: string }
export type NewClientResult =
  | { ok: true; venueId: string; slug: string; ownerEmail: string; password: string | null }
  | { ok: false; error: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A new restaurant with its first owner. An owner email that already has an account keeps its password. */
export async function createClient(db: Db, actorId: string, c: NewClient): Promise<NewClientResult> {
  const name = c.name.trim().slice(0, 80);
  const slug = (c.slug.trim() ? c.slug.trim().toLowerCase() : slugify(name));
  const email = c.ownerEmail.trim().toLowerCase();
  if (!name) return { ok: false, error: 'Enter the restaurant’s name.' };
  const bad = await slugProblem(db, slug, null);
  if (bad) return { ok: false, error: bad };
  if (!EMAIL.test(email)) return { ok: false, error: 'Enter the owner’s email.' };
  if (c.paidUntil && !DAY.test(c.paidUntil)) return { ok: false, error: 'Paid until must be a date.' };
  const lang = ['ka', 'en', 'ru'].includes(c.lang) ? c.lang : 'ka';
  const venueId = newId('v_');
  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>();
  const uid = existing?.id ?? newId('u_');
  const password = existing ? null : firstPassword();
  const stmts = [
    db.prepare('INSERT INTO venues (id, slug, name, default_lang, plan, paid_until, contact) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(venueId, slug, name, lang, c.plan.trim().slice(0, 40), c.paidUntil || null, c.contact.trim().slice(0, 200)),
  ];
  if (!existing) stmts.push(db.prepare('INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)').bind(uid, email, c.ownerName.trim().slice(0, 80), await hashPassword(password!)));
  stmts.push(db.prepare(`INSERT INTO memberships (user_id, venue_id, role) VALUES (?, ?, 'owner')`).bind(uid, venueId));
  stmts.push(audit(db, venueId, actorId, 'client.create', 'venue', venueId, { slug, owner: email }));
  await db.batch(stmts);
  return { ok: true, venueId, slug, ownerEmail: email, password };
}

export interface ClientEdit { plan: string; paidUntil: string; contact: string; note: string }
export async function updateClient(db: Db, actorId: string, id: string, e: ClientEdit): Promise<string | null> {
  if (e.paidUntil && !DAY.test(e.paidUntil)) return 'Paid until must be a date.';
  const before = await db.prepare('SELECT plan, paid_until FROM venues WHERE id = ?').bind(id).first<{ plan: string; paid_until: string | null }>();
  if (!before) return 'That restaurant doesn’t exist.';
  await db.batch([
    db.prepare('UPDATE venues SET plan = ?, paid_until = ?, contact = ?, client_note = ? WHERE id = ?')
      .bind(e.plan.trim().slice(0, 40), e.paidUntil || null, e.contact.trim().slice(0, 200), e.note.trim().slice(0, 2000), id),
    audit(db, id, actorId, 'client.update', 'venue', id, { plan: [before.plan, e.plan.trim()], paidUntil: [before.paid_until, e.paidUntil || null] }),
  ]);
  return null;
}

/** Pause or resume a restaurant's guest menu. Returns its slug so the caller can drop the cached pages. */
export async function setClientStatus(db: Db, actorId: string, id: string, status: 'active' | 'paused'): Promise<string | null> {
  const v = await db.prepare('SELECT slug FROM venues WHERE id = ?').bind(id).first<{ slug: string }>();
  if (!v) return null;
  await db.batch([
    db.prepare('UPDATE venues SET status = ? WHERE id = ?').bind(status, id),
    audit(db, id, actorId, status === 'paused' ? 'client.pause' : 'client.resume', 'venue', id),
  ]);
  return v.slug;
}

/** A new first password for the restaurant's main owner; they are signed out everywhere. */
export async function resetOwnerPassword(db: Db, actorId: string, id: string): Promise<{ email: string; password: string } | null> {
  const o = await db.prepare(`SELECT u.id, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.venue_id = ? AND m.role = 'owner' ORDER BY m.created_at, m.rowid LIMIT 1`)
    .bind(id).first<{ id: string; email: string }>();
  if (!o) return null;
  const password = firstPassword();
  await db.batch([
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(password), o.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(o.id),
    audit(db, id, actorId, 'support.owner_password', 'user', o.id),
  ]);
  return { email: o.email, password };
}

/** Support: this session now shows the restaurant's admin as its owner would see it. Logged on the restaurant. */
export async function openAsSupport(db: Db, actorId: string, sessionHash: string, id: string): Promise<boolean> {
  if (!(await db.prepare('SELECT 1 AS x FROM venues WHERE id = ?').bind(id).first())) return false;
  await db.batch([
    db.prepare('UPDATE sessions SET venue_id = ? WHERE id_hash = ? AND user_id = ?').bind(id, sessionHash, actorId),
    audit(db, id, actorId, 'support.open', 'venue', id),
  ]);
  return true;
}

/** Back from support: the admin session returns to the platform owner's own restaurant, or ends if they have none. */
export async function leaveSupport(db: Db, actorId: string, sessionHash: string): Promise<void> {
  const own = await db.prepare('SELECT venue_id FROM memberships WHERE user_id = ? ORDER BY created_at LIMIT 1').bind(actorId).first<{ venue_id: string }>();
  // with no restaurant of their own, the admin sign-in made for support simply ends
  if (!own) await db.prepare('DELETE FROM sessions WHERE id_hash = ? AND user_id = ?').bind(sessionHash, actorId).run();
  else await db.prepare('UPDATE sessions SET venue_id = ? WHERE id_hash = ? AND user_id = ?').bind(own.venue_id, sessionHash, actorId).run();
}

/** Which restaurant an admin request works on, and as whom. A platform user may be inside any restaurant (support). */
export async function resolveAdminVenue(
  db: Db, s: { user_id: string; venue_id: string | null; is_platform: number },
): Promise<{ venueId: string; role: 'owner' | 'editor'; support: boolean } | null> {
  const m = await db.prepare(
    `SELECT m.venue_id, m.role FROM memberships m WHERE m.user_id = ?
     ORDER BY CASE WHEN m.venue_id = ? THEN 0 ELSE 1 END, m.created_at LIMIT 1`,
  ).bind(s.user_id, s.venue_id ?? '').first<{ venue_id: string; role: 'owner' | 'editor' }>();
  if (s.is_platform && s.venue_id && m?.venue_id !== s.venue_id) {
    if (await db.prepare('SELECT 1 AS x FROM venues WHERE id = ?').bind(s.venue_id).first()) return { venueId: s.venue_id, role: 'owner', support: true };
  }
  return m ? { venueId: m.venue_id, role: m.role, support: false } : null;
}

// ── the control room's own team ──

export interface PlatformPerson { id: string; email: string; name: string; createdAt: string; restaurants: number }

/** Everyone who can open the control room. */
export async function listPlatformTeam(db: Db): Promise<PlatformPerson[]> {
  const rows = (await db.prepare(`SELECT u.id, u.email, u.name, u.created_at, (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS restaurants
    FROM users u WHERE u.is_platform = 1 ORDER BY u.created_at, u.email`).all<{ id: string; email: string; name: string; created_at: string; restaurants: number }>()).results;
  return rows.map((r) => ({ id: r.id, email: r.email, name: r.name, createdAt: r.created_at, restaurants: r.restaurants }));
}

/** Lets someone into the control room. A new email gets an account and a first password (shown once); an existing
 *  account keeps its password. */
export async function addPlatformPerson(db: Db, actorId: string, rawEmail: string, rawName: string): Promise<{ ok: true; email: string; password: string | null } | { ok: false; error: string }> {
  const email = rawEmail.trim().toLowerCase();
  const name = rawName.trim().slice(0, 80);
  if (!EMAIL.test(email)) return { ok: false, error: 'Enter a valid email.' };
  const u = await db.prepare('SELECT id, is_platform FROM users WHERE email = ?').bind(email).first<{ id: string; is_platform: number }>();
  if (u?.is_platform) return { ok: false, error: 'That person can already open the control room.' };
  let password: string | null = null;
  const id = u?.id ?? newId('u_');
  if (u) {
    await db.prepare('UPDATE users SET is_platform = 1 WHERE id = ?').bind(id).run();
  } else {
    password = firstPassword();
    await db.prepare('INSERT INTO users (id, email, name, password_hash, is_platform) VALUES (?, ?, ?, ?, 1)').bind(id, email, name, await hashPassword(password)).run();
  }
  await audit(db, '', actorId, 'platform.add', 'user', id, { email }).run();
  return { ok: true, email, password };
}

/** Takes someone out of the control room (their restaurant logins, if any, stay). Never yourself, never the last one. */
export async function removePlatformPerson(db: Db, actorId: string, id: string): Promise<string | null> {
  if (id === actorId) return 'You can’t remove yourself. Ask another control room person to do it.';
  const u = await db.prepare('SELECT email, is_platform, (SELECT COUNT(*) FROM memberships m WHERE m.user_id = users.id) AS restaurants FROM users WHERE id = ?')
    .bind(id).first<{ email: string; is_platform: number; restaurants: number }>();
  if (!u?.is_platform) return 'That person is not in the control room.';
  await db.batch([
    // an account made only for the control room goes; one that also runs a restaurant just loses the control room
    u.restaurants ? db.prepare('UPDATE users SET is_platform = 0 WHERE id = ?').bind(id) : db.prepare('DELETE FROM users WHERE id = ?').bind(id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    audit(db, '', actorId, 'platform.remove', 'user', id, { email: u.email }),
  ]);
  return null;
}

/** A new sign-in email for yourself, after proving the current password. */
export async function changeOwnEmail(db: Db, userId: string, rawEmail: string, password: string): Promise<{ ok: true; email: string } | { ok: false; error: string; wrongPassword?: true }> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: 'Enter a valid email.' };
  const u = await db.prepare('SELECT email, password_hash FROM users WHERE id = ?').bind(userId).first<{ email: string; password_hash: string }>();
  if (!u || !(await verifyPassword(password, u.password_hash))) return { ok: false, error: 'Your current password is not right.', wrongPassword: true };
  if (email === u.email) return { ok: true, email };
  if (await db.prepare('SELECT 1 AS x FROM users WHERE email = ? AND id != ?').bind(email, userId).first()) return { ok: false, error: 'Another account already uses that email.' };
  await db.batch([
    db.prepare('UPDATE users SET email = ? WHERE id = ?').bind(email, userId),
    audit(db, '', userId, 'platform.email', 'user', userId, { from: u.email, to: email }),
  ]);
  return { ok: true, email };
}
