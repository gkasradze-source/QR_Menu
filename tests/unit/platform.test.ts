import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { verifyPassword } from '../../src/lib/auth/password';
import { hashPassword } from '../../src/lib/auth/password';
import {
  addPlatformPerson, changeOwnEmail, changeSlug, createClient, currentSlug, deleteClient, getClient, leaveSupport, listClients, listPlatformTeam, openAsSupport, paidState, removePlatformPerson, resetOwnerPassword, resolveAdminVenue, setClientStatus, slugify, updateClient,
} from '../../src/lib/platform';

type D = ReturnType<typeof makeDb>;
const base = { lang: 'ka', ownerName: '', plan: 'Local', paidUntil: '', contact: '' };

describe('control room', () => {
  let db: D;
  beforeEach(async () => {
    db = makeDb();
    db.raw.exec(`INSERT INTO venues (id, slug, name) VALUES ('v1', 'erdinger-batumi', 'Erdinger')`);
    db.raw.prepare(`INSERT INTO users (id, email, password_hash, is_platform) VALUES ('boss', 'boss@x.test', ?, 1)`).run(await hashPassword('boss-password-1'));
    db.raw.exec(`INSERT INTO memberships (user_id, venue_id, role) VALUES ('boss', 'v1', 'owner')`);
    db.raw.exec(`INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES ('sid', 'boss', 'v1', '2999-01-01')`);
  });

  it('makes web addresses from Georgian, Russian and Latin names', () => {
    expect(slugify('ხინკლის სახლი')).toBe('khinklis-sakhli');
    expect(slugify('Кафе Пушкин')).toBe('kafe-pushkin');
    expect(slugify('  Café — Batumi! ')).toBe('cafe-batumi');
  });

  it('adds a restaurant with a new owner and a one-time password', async () => {
    const r = await createClient(db, 'boss', { ...base, name: 'Khinkali House', slug: '', ownerEmail: 'Owner@KH.ge' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.slug).toBe('khinkali-house');
    expect(r.password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    const u = db.raw.prepare(`SELECT u.password_hash h, m.role FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.email = 'owner@kh.ge' AND m.venue_id = ?`).get(r.venueId) as { h: string; role: string };
    expect(u.role).toBe('owner');
    expect(await verifyPassword(r.password!, u.h)).toBe(true);
    const c = await getClient(db, r.venueId);
    expect(c).toMatchObject({ name: 'Khinkali House', plan: 'Local', status: 'active', ownerEmail: 'owner@kh.ge', team: 1 });
  });

  it('keeps an existing account’s password and refuses bad or taken addresses', async () => {
    const r = await createClient(db, 'boss', { ...base, name: 'Second place', slug: 'second', ownerEmail: 'boss@x.test' });
    expect(r).toMatchObject({ ok: true, password: null });
    expect(await createClient(db, 'boss', { ...base, name: 'X', slug: 'second', ownerEmail: 'a@b.ge' })).toMatchObject({ ok: false });
    expect(await createClient(db, 'boss', { ...base, name: 'X', slug: 'admin', ownerEmail: 'a@b.ge' })).toMatchObject({ ok: false });
    expect(await createClient(db, 'boss', { ...base, name: 'X', slug: 'Bad Slug', ownerEmail: 'a@b.ge' })).toMatchObject({ ok: false });
    expect(await createClient(db, 'boss', { ...base, name: 'X', slug: 'ok-slug', ownerEmail: 'nope' })).toMatchObject({ ok: false });
  });

  it('marks payments overdue and due soon, and lists those first', async () => {
    expect(paidState(null, '2027-01-10')).toBe('none');
    expect(paidState('2027-01-09', '2027-01-10')).toBe('overdue');
    expect(paidState('2027-01-24', '2027-01-10')).toBe('soon');
    expect(paidState('2027-01-25', '2027-01-10')).toBe('ok');
    const a = await createClient(db, 'boss', { ...base, name: 'Aaa', slug: 'aaa', ownerEmail: 'a@a.ge', paidUntil: '2027-06-01' });
    const z = await createClient(db, 'boss', { ...base, name: 'Zzz', slug: 'zzz', ownerEmail: 'z@z.ge', paidUntil: '2027-01-01' });
    expect(a.ok && z.ok).toBe(true);
    const list = await listClients(db, '2027-01-10');
    expect(list.map((c) => c.slug)).toEqual(['zzz', 'erdinger-batumi', 'aaa']);
    if (!a.ok) return;
    expect(await updateClient(db, 'boss', a.venueId, { plan: 'Resort', paidUntil: 'soon', contact: '', note: '' })).toBeTruthy();
    expect(await updateClient(db, 'boss', a.venueId, { plan: 'Resort', paidUntil: '2027-01-05', contact: 'Nino 599', note: 'pays cash' })).toBeNull();
    expect(await getClient(db, a.venueId, '2027-01-10')).toMatchObject({ plan: 'Resort', paid: 'overdue', contact: 'Nino 599', note: 'pays cash' });
  });

  it('pauses and resumes a menu, logged on the restaurant', async () => {
    expect(await setClientStatus(db, 'boss', 'v1', 'paused')).toBe('erdinger-batumi');
    expect((await getClient(db, 'v1'))?.status).toBe('paused');
    await setClientStatus(db, 'boss', 'v1', 'active');
    const acts = db.raw.prepare(`SELECT action FROM audit_log WHERE venue_id = 'v1' ORDER BY id`).all() as { action: string }[];
    expect(acts.map((a) => a.action)).toEqual(['client.pause', 'client.resume']);
  });

  it('gives the owner a new password and signs them out', async () => {
    const r = await createClient(db, 'boss', { ...base, name: 'P', slug: 'pp', ownerEmail: 'p@p.ge' });
    if (!r.ok) throw new Error();
    const uid = (db.raw.prepare(`SELECT id FROM users WHERE email = 'p@p.ge'`).get() as { id: string }).id;
    db.raw.prepare(`INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES ('ps', ?, ?, '2999-01-01')`).run(uid, r.venueId);
    const n = await resetOwnerPassword(db, 'boss', r.venueId);
    expect(n?.email).toBe('p@p.ge');
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM sessions WHERE user_id = ?`).get(uid)).toEqual({ n: 0 });
  });

  it('support: a platform user opens any restaurant as owner and comes back; others never can', async () => {
    const r = await createClient(db, 'boss', { ...base, name: 'Other', slug: 'other', ownerEmail: 'o@o.ge' });
    if (!r.ok) throw new Error();
    expect(await resolveAdminVenue(db, { user_id: 'boss', venue_id: 'v1', is_platform: 1 })).toEqual({ venueId: 'v1', role: 'owner', support: false });
    expect(await openAsSupport(db, 'boss', 'sid', r.venueId)).toBe(true);
    const s = db.raw.prepare(`SELECT venue_id FROM sessions WHERE id_hash = 'sid'`).get() as { venue_id: string };
    expect(s.venue_id).toBe(r.venueId);
    expect(await resolveAdminVenue(db, { user_id: 'boss', venue_id: r.venueId, is_platform: 1 })).toEqual({ venueId: r.venueId, role: 'owner', support: true });
    // the same session for someone who doesn't run the platform falls back to their own restaurant
    expect(await resolveAdminVenue(db, { user_id: 'boss', venue_id: r.venueId, is_platform: 0 })).toEqual({ venueId: 'v1', role: 'owner', support: false });
    await leaveSupport(db, 'boss', 'sid');
    expect((db.raw.prepare(`SELECT venue_id FROM sessions WHERE id_hash = 'sid'`).get() as { venue_id: string }).venue_id).toBe('v1');
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM audit_log WHERE venue_id = ? AND action = 'support.open'`).get(r.venueId)).toEqual({ n: 1 });
  });

  it('team: adds a new or existing person, never removes yourself, and keeps restaurant logins', async () => {
    const n = await addPlatformPerson(db, 'boss', ' Nino@X.test ', 'Nino');
    expect(n).toMatchObject({ ok: true, email: 'nino@x.test' });
    if (!n.ok) return;
    const nino = db.raw.prepare(`SELECT id, password_hash h FROM users WHERE email = 'nino@x.test'`).get() as { id: string; h: string };
    expect(await verifyPassword(n.password!, nino.h)).toBe(true);
    expect(await addPlatformPerson(db, 'boss', 'nino@x.test', '')).toMatchObject({ ok: false });
    expect(await addPlatformPerson(db, 'boss', 'nope', '')).toMatchObject({ ok: false });
    const c = await createClient(db, 'boss', { ...base, name: 'Cafe', slug: 'cafe', ownerEmail: 'own@cafe.ge' });
    expect(await addPlatformPerson(db, 'boss', 'own@cafe.ge', '')).toMatchObject({ ok: true, password: null });
    expect((await listPlatformTeam(db)).map((t) => t.email).sort()).toEqual(['boss@x.test', 'nino@x.test', 'own@cafe.ge']);
    expect(await removePlatformPerson(db, 'boss', 'boss')).toMatch(/yourself/);
    const own = db.raw.prepare(`SELECT id FROM users WHERE email = 'own@cafe.ge'`).get() as { id: string };
    expect(await removePlatformPerson(db, 'boss', own.id)).toBeNull();
    expect(db.raw.prepare(`SELECT is_platform p FROM users WHERE id = ?`).get(own.id)).toEqual({ p: 0 });
    expect(c.ok).toBe(true);
    db.raw.exec(`INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES ('nsid', '${nino.id}', NULL, '2999-01-01')`);
    expect(await removePlatformPerson(db, 'boss', nino.id)).toBeNull();
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM users WHERE id = ?`).get(nino.id)).toEqual({ n: 0 });
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM sessions WHERE user_id = ?`).get(nino.id)).toEqual({ n: 0 });
    expect(await removePlatformPerson(db, 'boss', nino.id)).toMatch(/not in the control room/);
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM audit_log WHERE action IN ('platform.add', 'platform.remove')`).get()).toEqual({ n: 4 });
  });

  it('changes your own sign-in email only with the right password and a free address', async () => {
    db.raw.exec(`INSERT INTO users (id, email, password_hash) VALUES ('other', 'taken@x.test', 'x')`);
    expect(await changeOwnEmail(db, 'boss', 'new@x.test', 'wrong')).toMatchObject({ ok: false, wrongPassword: true });
    expect(await changeOwnEmail(db, 'boss', 'taken@x.test', 'boss-password-1')).toMatchObject({ ok: false });
    expect(await changeOwnEmail(db, 'boss', 'bad', 'boss-password-1')).toMatchObject({ ok: false });
    expect(await changeOwnEmail(db, 'boss', ' New@X.test', 'boss-password-1')).toMatchObject({ ok: true });
    expect(db.raw.prepare(`SELECT email FROM users WHERE id = 'boss'`).get()).toEqual({ email: 'new@x.test' });
  });
});

describe('web address and deleting a restaurant', () => {
  let db: D;
  beforeEach(async () => {
    db = makeDb();
    db.raw.prepare(`INSERT INTO users (id, email, password_hash, is_platform) VALUES ('boss', 'boss@x.test', ?, 1)`).run(await hashPassword('boss-password-1'));
  });

  it('changes the web address; the old one forwards and is not given to anyone else', async () => {
    const a = await createClient(db, 'boss', { ...base, name: 'A', slug: 'aaa', ownerEmail: 'a@a.ge' });
    const b = await createClient(db, 'boss', { ...base, name: 'B', slug: 'bbb', ownerEmail: 'b@b.ge' });
    if (!a.ok || !b.ok) throw new Error();
    expect(await changeSlug(db, 'boss', a.venueId, 'bbb')).toMatchObject({ ok: false });
    expect(await changeSlug(db, 'boss', a.venueId, 'Bad Name')).toMatchObject({ ok: false });
    expect(await changeSlug(db, 'boss', a.venueId, 'aaa-batumi')).toEqual({ ok: true, old: 'aaa', slug: 'aaa-batumi' });
    expect(await currentSlug(db, 'aaa')).toBe('aaa-batumi');
    expect(await changeSlug(db, 'boss', b.venueId, 'aaa')).toMatchObject({ ok: false });
    expect(await createClient(db, 'boss', { ...base, name: 'C', slug: 'aaa', ownerEmail: 'c@c.ge' })).toMatchObject({ ok: false });
    // a restaurant may go back to its own earlier address
    expect(await changeSlug(db, 'boss', a.venueId, 'aaa')).toMatchObject({ ok: true, slug: 'aaa' });
    expect(await currentSlug(db, 'aaa-batumi')).toBe('aaa');
    expect(await currentSlug(db, 'aaa')).toBeNull();
  });

  it('deletes a restaurant and every row it owns, only with its exact name; shared and platform logins stay', async () => {
    const a = await createClient(db, 'boss', { ...base, name: 'Gone Cafe', slug: 'gone', ownerEmail: 'solo@x.ge' });
    const b = await createClient(db, 'boss', { ...base, name: 'Stays', slug: 'stays', ownerEmail: 'shared@x.ge' });
    if (!a.ok || !b.ok) throw new Error();
    const r = db.raw;
    r.exec(`INSERT INTO memberships (user_id, venue_id, role) SELECT id, '${a.venueId}', 'editor' FROM users WHERE email = 'shared@x.ge'`);
    r.exec(`INSERT INTO memberships (user_id, venue_id, role) VALUES ('boss', '${a.venueId}', 'owner')`);
    r.exec(`INSERT INTO categories (id, venue_id, position) VALUES ('c1', '${a.venueId}', 0)`);
    r.exec(`INSERT INTO items (id, venue_id, category_id, position) VALUES ('i1', '${a.venueId}', 'c1', 0)`);
    r.exec(`INSERT INTO tables (id, venue_id, label, short_code) VALUES ('t1', '${a.venueId}', '', 'abcdefg')`);
    r.exec(`INSERT INTO scan_events (venue_id, table_id, day) VALUES ('${a.venueId}', 't1', '2026-12-01')`);
    await changeSlug(db, 'boss', a.venueId, 'gone-2');
    expect(await deleteClient(db, 'boss', a.venueId, 'Gone')).toMatchObject({ ok: false });
    expect(await deleteClient(db, 'boss', a.venueId, ' Gone Cafe ')).toMatchObject({ ok: true, slug: 'gone-2' });
    const tables = (r.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name);
    for (const t of tables) {
      if (t === 'audit_log' || !(r.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).some((c) => c.name === 'venue_id')) continue;
      expect(r.prepare(`SELECT COUNT(*) n FROM ${t} WHERE venue_id = ?`).get(a.venueId), t).toEqual({ n: 0 });
    }
    expect(r.prepare(`SELECT COUNT(*) n FROM venues WHERE id = ?`).get(a.venueId)).toEqual({ n: 0 });
    const emails = (r.prepare(`SELECT email FROM users ORDER BY email`).all() as { email: string }[]).map((u) => u.email);
    expect(emails).toEqual(['boss@x.test', 'shared@x.ge']);
    expect(await currentSlug(db, 'gone')).toBeNull();
    expect(r.prepare(`SELECT action FROM audit_log WHERE venue_id = ?`).all(a.venueId)).toEqual([{ action: 'client.delete' }]);
    expect((await getClient(db, b.venueId))?.team).toBe(1);
  });
});
