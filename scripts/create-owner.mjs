// Prints SQL that creates (or resets) an owner for a venue. Usage:
//   node scripts/create-owner.mjs <email> <password> <venue-slug> [name] > owner.sql
//   npx wrangler d1 execute DB --local --file=owner.sql   (or --remote)
// The password only ever exists in your shell and as a PBKDF2 hash in D1.
import { webcrypto as crypto, createHash } from 'node:crypto';

const [email, password, slug, name = ''] = process.argv.slice(2);
if (!email || !password || !slug) { console.error('usage: create-owner.mjs <email> <password> <venue-slug> [name]'); process.exit(1); }
if (password.length < 10) { console.error('password must be at least 10 characters'); process.exit(1); }
const ITER = 100_000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256));
const b64 = (u) => Buffer.from(u).toString('base64');
const hash = ['pbkdf2', 'sha256', String(ITER), b64(salt), b64(bits)].join('$');
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const uid = 'u_' + createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 12);
console.log(`INSERT INTO users (id, email, name, password_hash) VALUES (${q(uid)}, ${q(email)}, ${q(name)}, ${q(hash)})
  ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash;`);
console.log(`INSERT OR IGNORE INTO memberships (user_id, venue_id, role) SELECT u.id, v.id, 'owner' FROM users u, venues v WHERE u.email = ${q(email)} AND v.slug = ${q(slug)};`);
console.log(`DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ${q(email)});`);
