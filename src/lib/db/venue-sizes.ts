import { labelTexts } from '../i18n';
import { newId } from '../ids';
import { audit } from './admin';
import type { Lang } from './menu';
import type { Db, Stmt } from './types';

/** The venue's own size names. A size on a dish whose label matches one shows in each language as the owner wrote
 *  it; every other label goes through the built-in translation of size words and units (labelTexts). */

export interface VenueSize { id: string; label: string; texts: Partial<Record<Lang, string>>; position: number }

export const sizeKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** The query, for reading the sizes in one batch with the rest of a menu (sizesFromRows reads its rows). */
export const listSizesStmt = (db: Db, venueId: string): Stmt =>
  db.prepare('SELECT id, label, texts_json, position FROM venue_sizes WHERE venue_id = ? ORDER BY position, label').bind(venueId);
export function sizesFromRows(rows: unknown[]): VenueSize[] {
  return (rows as { id: string; label: string; texts_json: string; position: number }[])
    .map((r) => ({ id: r.id, label: r.label, position: r.position, texts: safeTexts(r.texts_json) }));
}
export async function listSizes(db: Db, venueId: string): Promise<VenueSize[]> {
  return sizesFromRows((await listSizesStmt(db, venueId).all()).results);
}

function safeTexts(json: string): Partial<Record<Lang, string>> {
  try { const o = JSON.parse(json) as Record<string, unknown>; return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string')) as Partial<Record<Lang, string>>; } catch { return {}; }
}

/** Texts for a label in every language: the venue's own entry (empty languages fall back to the built-in reading). */
export function sizeTexts(label: string, own: Map<string, VenueSize>): Record<Lang, string> {
  const auto = labelTexts(label);
  const v = own.get(sizeKey(label));
  if (!v) return auto;
  return Object.fromEntries(Object.entries(auto).map(([l, a]) => [l, v.texts[l as Lang]?.trim() || a])) as Record<Lang, string>;
}

/** A label the built-in translation can't read (no known size word or unit changes between languages). */
export function untranslated(label: string): boolean {
  const t = labelTexts(label);
  return /\p{L}/u.test(label) && t.ka === t.en && t.en === t.ru;
}

export async function saveSize(db: Db, venueId: string, userId: string | null, s: { id?: string | undefined; label: string; texts: Partial<Record<Lang, string>> }): Promise<string> {
  const label = s.label.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!label) throw new Error('label_required');
  const texts = JSON.stringify(Object.fromEntries(Object.entries(s.texts).map(([l, x]) => [l, (x ?? '').trim().slice(0, 40)]).filter(([, x]) => x)));
  const key = sizeKey(label);
  const clash = await db.prepare('SELECT id FROM venue_sizes WHERE venue_id = ? AND label_key = ?').bind(venueId, key).first<{ id: string }>();
  if (clash && clash.id !== s.id) throw new Error('size_exists');
  if (s.id) {
    await db.batch([
      db.prepare('UPDATE venue_sizes SET label = ?, label_key = ?, texts_json = ? WHERE id = ? AND venue_id = ?').bind(label, key, texts, s.id, venueId),
      audit(db, venueId, userId, 'size.save', 'size', s.id, { label }),
    ]);
    return s.id;
  }
  const id = newId('z_');
  const pos = (await db.prepare('SELECT COALESCE(MAX(position), 0) AS p FROM venue_sizes WHERE venue_id = ?').bind(venueId).first<{ p: number }>())?.p ?? 0;
  await db.batch([
    db.prepare('INSERT INTO venue_sizes (id, venue_id, label, label_key, texts_json, position) VALUES (?, ?, ?, ?, ?, ?)').bind(id, venueId, label, key, texts, pos + 1),
    audit(db, venueId, userId, 'size.add', 'size', id, { label }),
  ]);
  return id;
}

export async function deleteSize(db: Db, venueId: string, userId: string | null, id: string): Promise<void> {
  await db.batch([db.prepare('DELETE FROM venue_sizes WHERE id = ? AND venue_id = ?').bind(id, venueId), audit(db, venueId, userId, 'size.delete', 'size', id)]);
}

/** After a dish is saved: sizes typed there that nothing can translate join the library, so the owner can name
 *  them in every language once. */
export async function learnSizes(db: Db, venueId: string, labels: string[]): Promise<number> {
  let added = 0;
  for (const l of labels) {
    const label = l.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!label || !untranslated(label)) continue;
    const key = sizeKey(label);
    if (await db.prepare('SELECT 1 AS ok FROM venue_sizes WHERE venue_id = ? AND label_key = ?').bind(venueId, key).first()) continue;
    await db.prepare(`INSERT OR IGNORE INTO venue_sizes (id, venue_id, label, label_key, texts_json, position)
      VALUES (?, ?, ?, ?, '{}', (SELECT COALESCE(MAX(position), 0) + 1 FROM venue_sizes WHERE venue_id = ?))`)
      .bind(newId('z_'), venueId, label, key, venueId).run();
    added++;
  }
  return added;
}
