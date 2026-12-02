import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { changeOwnPassword, ownerSetsPassword, primaryOwnerId, teamGuard } from '../../src/lib/auth/account';
import { hashPassword, verifyPassword } from '../../src/lib/auth/password';
import { sha256Hex } from '../../src/lib/hash';

const hashOf = (db: ReturnType<typeof makeDb>, id: string) => (db.raw.prepare('SELECT password_hash h FROM users WHERE id = ?').get(id) as { h: string }).h;
const sessions = (db: ReturnType<typeof makeDb>, id: string) => (db.raw.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id = ?').get(id) as { n: number }).n;

describe('passwords without email', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(async () => {
    db = makeDb();
    const r = db.raw;
    r.exec(`INSERT INTO venues (id, slug, name) VALUES ('v1', 'a', 'A'), ('v2', 'b', 'B')`);
    const h = await hashPassword('old-password-1');
    for (const u of ['owner', 'editor', 'shared', 'other']) r.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run(u, `${u}@x.test`, h);
    r.exec(`INSERT INTO memberships (user_id, venue_id, role) VALUES ('owner', 'v1', 'owner'), ('editor', 'v1', 'editor'), ('shared', 'v1', 'editor'), ('shared', 'v2', 'editor'), ('other', 'v2', 'owner')`);
    const future = new Date(Date.now() + 86400_000).toISOString();
    for (const [u, t] of [['owner', 'a'.repeat(64)], ['owner', 'b'.repeat(64)], ['editor', 'c'.repeat(64)]] as const) {
      r.prepare('INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES (?, ?, ?, ?)').run(await sha256Hex(t), u, 'v1', future);
    }
  });

  it('a user changes their own password with the current one; other sessions end, this one stays', async () => {
    expect(await changeOwnPassword(db, 'owner', 'a'.repeat(64), 'wrong', 'new-password-22', 'new-password-22')).toMatchObject({ ok: false });
    expect(await changeOwnPassword(db, 'owner', 'a'.repeat(64), 'old-password-1', 'short', 'short')).toMatchObject({ ok: false });
    expect(await changeOwnPassword(db, 'owner', 'a'.repeat(64), 'old-password-1', 'new-password-22', 'new-password-23')).toMatchObject({ ok: false });
    expect(sessions(db, 'owner')).toBe(2);
    expect(await changeOwnPassword(db, 'owner', 'a'.repeat(64), 'old-password-1', 'new-password-22', 'new-password-22')).toEqual({ ok: true });
    expect(await verifyPassword('new-password-22', hashOf(db, 'owner'))).toBe(true);
    expect(sessions(db, 'owner')).toBe(1);
    expect(sessions(db, 'editor')).toBe(1);
  });

  it('an owner sets a new password for a teammate and signs them out everywhere', async () => {
    expect(await ownerSetsPassword(db, 'v1', 'owner', 'editor', 'teammate-pass-9')).toEqual({ ok: true });
    expect(await verifyPassword('teammate-pass-9', hashOf(db, 'editor'))).toBe(true);
    expect(sessions(db, 'editor')).toBe(0);
  });

  it('refuses editors, strangers, people outside the team, short passwords and teammates shared with another venue', async () => {
    expect(await ownerSetsPassword(db, 'v1', 'editor', 'owner', 'teammate-pass-9')).toMatchObject({ ok: false });
    expect(await ownerSetsPassword(db, 'v1', 'owner', 'other', 'teammate-pass-9')).toMatchObject({ ok: false });
    expect(await ownerSetsPassword(db, 'v1', 'owner', 'editor', 'short')).toMatchObject({ ok: false });
    expect(await ownerSetsPassword(db, 'v1', 'owner', 'owner', 'teammate-pass-9')).toMatchObject({ ok: false });
    const shared = await ownerSetsPassword(db, 'v1', 'owner', 'shared', 'teammate-pass-9');
    expect(shared).toMatchObject({ ok: false });
    expect(await verifyPassword('old-password-1', hashOf(db, 'shared'))).toBe(true);
  });

  it('only the main (first) owner can remove or reset another owner; nobody can touch the main owner', async () => {
    const h = await hashPassword('old-password-1');
    db.raw.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run('co', 'co@x.test', h);
    db.raw.exec(`INSERT INTO memberships (user_id, venue_id, role, created_at) VALUES ('co', 'v1', 'owner', datetime('now', '+1 minute'))`);
    expect(await primaryOwnerId(db, 'v1')).toBe('owner');
    expect(await teamGuard(db, 'v1', 'co', 'owner')).toMatch(/main owner/);
    expect(await ownerSetsPassword(db, 'v1', 'co', 'owner', 'takeover-pass-1')).toMatchObject({ ok: false });
    expect(await verifyPassword('old-password-1', hashOf(db, 'owner'))).toBe(true);
    expect(await teamGuard(db, 'v1', 'co', 'editor')).toBeNull();
    expect(await teamGuard(db, 'v1', 'owner', 'co')).toBeNull();
    expect(await ownerSetsPassword(db, 'v1', 'owner', 'co', 'co-new-pass-1')).toEqual({ ok: true });
  });
});
