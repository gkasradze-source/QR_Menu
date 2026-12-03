// CI helper: give Erdinger Batumi the dark front page Giorgi drew (3 Dec 2026), once.
//
//   node scripts/seed-front.mjs <sections.json> <outDir>
//
// <sections.json> is `wrangler d1 execute --json` output listing the venue's visible top-level sections
// (id, English name) in menu order. Photos are cut from Giorgi's own mockup (seed/front-page/, his request in
// the project thread) and made in the sizes the admin upload makes: hero and tiles 800 and 1600 px wide WebP,
// the logo 512 px WebP with transparency. Writes:
//   <outDir>/p/<key>-800.webp, <outDir>/p/<key>-1600.webp, <outDir>/l/<key>.webp   files to put in R2
//   <outDir>/front.sql   sets the front page only while the owner has none, and the logo only while there is none
// The SQL writes a `home.seeded` audit row; the workflow skips this step once it exists, so later owner edits stay.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const [listFile, outDir] = process.argv.slice(2);
if (!listFile || !outDir) throw new Error('usage: seed-front.mjs <sections.json> <outDir>');
const V = 'v_' + createHash('sha256').update('erdinger-batumi').digest('hex').slice(0, 12);
const sections = JSON.parse(readFileSync(listFile, 'utf8'))[0].results;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 24);
mkdirSync(outDir + '/p', { recursive: true });
mkdirSync(outDir + '/l', { recursive: true });

async function photo(file) {
  const img = sharp(root + 'seed/front-page/' + file);
  const f1600 = await img.clone().resize({ width: 1600 }).webp({ quality: 80 }).toBuffer();
  const f800 = await img.clone().resize({ width: 800 }).webp({ quality: 80 }).toBuffer();
  const key = hash(f1600);
  writeFileSync(`${outDir}/p/${key}-1600.webp`, f1600);
  writeFileSync(`${outDir}/p/${key}-800.webp`, f800);
  return key;
}

const hero = await photo('hero.jpg');
// tile photos by the section's English name; the other sections show their first dish photo
const byName = { dishes: await photo('dishes.jpg'), beverages: await photo('beverages.jpg') };
const tiles = sections.slice(0, 8).map((s, n) => ({
  id: `t${n + 1}`, title: {}, photo: byName[String(s.name ?? '').trim().toLowerCase()] ?? null, to: { kind: 'cat', id: s.id },
}));
const home = {
  on: true, look: 'dark', pattern: false, hero, // the photo has its own lozenges
  kicker: { ka: 'რესტორანი და ლუდის ბარი', en: 'Restaurant & beer bar', ru: 'Ресторан и пивной бар' },
  headline: { ka: 'ERDINGER', en: 'ERDINGER', ru: 'ERDINGER' },
  tagline: { ka: 'ბათუმი', en: 'Batumi', ru: 'Батуми' },
  tiles,
  location: { on: true, title: { ka: 'ბათუმი', en: 'Batumi', ru: 'Батуми' }, sub: { ka: 'ძველი ქალაქი, ბათუმი, საქართველო', en: 'Old Town, Batumi, Georgia', ru: 'Старый город, Батуми, Грузия' }, photo: null },
};

const logoImg = sharp(root + 'seed/front-page/logo.png').resize({ width: 512, height: 512, fit: 'inside' });
const logo = await logoImg.webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
const logoKey = `l/${hash(logo.data)}.webp`;
writeFileSync(`${outDir}/${logoKey}`, logo.data);

const sql = [
  `UPDATE venues SET home_json = ${q(JSON.stringify(home))} WHERE id = ${q(V)} AND home_json = '{}';`,
  `UPDATE venues SET theme_json = json_set(theme_json, '$.logoKey', ${q(logoKey)}, '$.logoW', ${logo.info.width}, '$.logoH', ${logo.info.height}, '$.logoHasName', json('true')) WHERE id = ${q(V)} AND json_extract(theme_json, '$.logoKey') IS NULL;`,
  `INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (${q(V)}, NULL, 'home.seeded', 'venue', ${q(V)}, ${q(JSON.stringify({ look: 'dark', tiles: tiles.length, hero, logo: logoKey }))});`,
];
writeFileSync(`${outDir}/front.sql`, sql.join('\n') + '\n');
console.log(`Front page: ${tiles.length} tiles (${sections.map((s) => s.name).join(', ')}), hero ${hero}, logo ${logoKey}`);
