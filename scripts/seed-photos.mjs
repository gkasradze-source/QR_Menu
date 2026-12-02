// CI helper: give seeded Erdinger dishes their photos, once.
//
//   node scripts/seed-photos.mjs <no-photo.json> <outDir>
//
// <no-photo.json> is `wrangler d1 execute --json` output listing the venue's dish ids that have no
// photo yet. For each mapped dish among them it downloads the source photo, makes the same two
// sizes the admin upload makes (400 px square WebP, 800 px wide WebP), names them by content hash
// and writes:
//   <outDir>/p/<key>-400.webp, <outDir>/p/<key>-800.webp   files to put in R2
//   <outDir>/photos.sql                                     sets photo_key only where it is still NULL
// A dish that already has a photo (one the owner uploaded) is never touched. The SQL also writes a
// `photos.seeded` audit row; the workflow skips this whole step once that row exists, so a photo the
// owner later removes does not come back on the next deploy. PHOTO_BASE_URL overrides the source (tests).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const [listFile, outDir] = process.argv.slice(2);
if (!listFile || !outDir) throw new Error('usage: seed-photos.mjs <no-photo.json> <outDir>');

const src = JSON.parse(readFileSync(root + 'seed/erdinger-photos.json', 'utf8'));
const V = 'v_' + createHash('sha256').update(src.venue).digest('hex').slice(0, 12);
const noPhoto = new Set(JSON.parse(readFileSync(listFile, 'utf8'))[0].results.map((r) => r.id));
const todo = src.photos.filter((p) => noPhoto.has(p.item));
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

mkdirSync(outDir + '/p', { recursive: true });
const sql = [];
const skipped = [];
let retry = 0; // network errors and 5xx; a 404 means the source has no such file, so retrying won't help
for (const p of todo) {
  const res = await fetch((process.env.PHOTO_BASE_URL ?? src.baseUrl) + p.file).catch((e) => ({ ok: false, status: String(e) }));
  if (!res.ok) { skipped.push(`${p.name} (${p.file}: ${res.status})`); if (res.status !== 404) retry++; continue; }
  const input = Buffer.from(await res.arrayBuffer());
  const img = sharp(input, { failOn: 'none' }).rotate(); // apply EXIF orientation
  const f800 = await img.clone().resize({ width: 800, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const f400 = await img.clone().resize({ width: 400, height: 400, fit: 'cover', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const key = createHash('sha256').update(f800).digest('hex').slice(0, 24);
  writeFileSync(`${outDir}/p/${key}-800.webp`, f800);
  writeFileSync(`${outDir}/p/${key}-400.webp`, f400);
  sql.push(`UPDATE items SET photo_key = ${q(key)}, updated_at = datetime('now') WHERE id = ${q(p.item)} AND venue_id = ${q(V)} AND photo_key IS NULL;`);
  sql.push(`INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (${q(V)}, NULL, 'item.photo', 'item', ${q(p.item)}, ${q(JSON.stringify({ to: key, source: src.baseUrl + p.file }))});`);
  console.log(`${p.name}: ${p.file} -> ${key} (${Math.round(f400.length / 1024)} KB / ${Math.round(f800.length / 1024)} KB)`);
}
// Mark the venue done unless a download may succeed later; then the next deploy retries the missing ones.
if (!retry) sql.push(`INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (${q(V)}, NULL, 'photos.seeded', 'venue', ${q(V)}, ${q(JSON.stringify({ added: todo.length - skipped.length, missingAtSource: skipped }))});`);
writeFileSync(`${outDir}/photos.sql`, sql.join('\n') + '\n');
console.log(`${todo.length - skipped.length} photos ready, ${src.photos.length - todo.length} mapped dishes skipped (already have a photo or are no longer on the menu), ${skipped.length} failed to download.`);
for (const s of skipped) console.log('::warning::Photo not downloaded: ' + s);
