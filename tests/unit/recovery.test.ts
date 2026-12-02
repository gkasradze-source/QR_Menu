import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { checkResetToken, createResetToken, resetEmail, resetWithToken } from '../../src/lib/auth/recovery';
import { hashPassword, verifyPassword } from '../../src/lib/auth/password';
import { sha256Hex } from '../../src/lib/hash';

type D = ReturnType<typeof makeDb>;
const hashOf = (db: D, id: string) => (db.raw.prepare('SELECT password_hash h FROM users WHERE id = ?').get(id) as { h: string }).h;
const count = (db: D, sql: string, ...p: string[]) => (db.raw.prepare(sql).get(...p) as { n: number }).n;

describe('forgot-password links', () => {
  let db: D;
  beforeEach(async () => {
    db = makeDb();
    db.raw.exec(`INSERT INTO venues (id, slug, name) VALUES ('v1', 'a', 'A')`);
    const h = await hashPassword('old-password-1');
    for (const u of ['owner', 'nobody']) db.raw.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run(u, `${u}@x.test`, h);
    db.raw.exec(`INSERT INTO memberships (user_id, venue_id, role) VALUES ('owner', 'v1', 'owner')`);
    db.raw.prepare('INSERT INTO sessions (id_hash, user_id, venue_id, expires_at) VALUES (?, ?, ?, ?)')
      .run(await sha256Hex('a'.repeat(64)), 'owner', 'v1', new Date(Date.now() + 86400_000).toISOString());
  });

  it('makes a link only for an account with a team, matching email case-insensitively; stores only a hash', async () => {
    expect(await createResetToken(db, 'missing@x.test')).toBeNull();
    expect(await createResetToken(db, 'nobody@x.test')).toBeNull();
    const t = await createResetToken(db, '  OWNER@x.test ');
    expect(t).toMatchObject({ userId: 'owner', email: 'owner@x.test' });
    expect(t!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(count(db, 'SELECT COUNT(*) n FROM password_resets WHERE token_hash = ?', t!.token)).toBe(0);
    expect(count(db, 'SELECT COUNT(*) n FROM password_resets WHERE token_hash = ?', await sha256Hex(t!.token))).toBe(1);
  });

  it('sets the new password, signs out everywhere, and the link works only once', async () => {
    const t = (await createResetToken(db, 'owner@x.test'))!;
    expect(await checkResetToken(db, t.token)).toEqual({ userId: 'owner', email: 'owner@x.test' });
    expect(await resetWithToken(db, t.token, 'short', 'short')).toMatchObject({ ok: false });
    expect(await resetWithToken(db, t.token, 'new-password-22', 'new-password-23')).toMatchObject({ ok: false });
    expect(await resetWithToken(db, t.token, 'new-password-22', 'new-password-22')).toMatchObject({ ok: true });
    expect(await verifyPassword('new-password-22', hashOf(db, 'owner'))).toBe(true);
    expect(count(db, 'SELECT COUNT(*) n FROM sessions WHERE user_id = ?', 'owner')).toBe(0);
    expect(await checkResetToken(db, t.token)).toBeNull();
    expect(await resetWithToken(db, t.token, 'another-pass-33', 'another-pass-33')).toMatchObject({ ok: false });
    expect(await verifyPassword('new-password-22', hashOf(db, 'owner'))).toBe(true);
  });

  it('expires after an hour, and a newer link replaces an older one', async () => {
    const t0 = new Date('2026-12-02T10:00:00Z');
    const a = (await createResetToken(db, 'owner@x.test', t0))!;
    expect(await checkResetToken(db, a.token, new Date('2026-12-02T10:59:00Z'))).not.toBeNull();
    expect(await checkResetToken(db, a.token, new Date('2026-12-02T11:00:01Z'))).toBeNull();
    const b = (await createResetToken(db, 'owner@x.test', new Date('2026-12-02T10:10:00Z')))!;
    expect(await checkResetToken(db, a.token, new Date('2026-12-02T10:20:00Z'))).toBeNull();
    expect(await checkResetToken(db, b.token, new Date('2026-12-02T10:20:00Z'))).not.toBeNull();
  });

  it('refuses malformed and unknown tokens', async () => {
    for (const bad of [null, undefined, '', 'abc', 'g'.repeat(64), 'f'.repeat(64)]) expect(await checkResetToken(db, bad)).toBeNull();
  });

  it('the email carries the link and escapes it in HTML', () => {
    const m = resetEmail('https://m.test/admin/reset?token=ab&x="1"');
    expect(m.text).toContain('https://m.test/admin/reset?token=ab&x="1"');
    expect(m.html).toContain('href="https://m.test/admin/reset?token=ab&amp;x=&quot;1&quot;"');
  });
});
