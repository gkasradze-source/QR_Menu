import { sourceHash } from '../hash';
import { newId } from '../ids';
import { audit } from './admin';
import { LANGS, type Lang } from './menu';
import { parseExtraLangs, venueLangs, type GuestLang } from '../langs';
import type { Db, Stmt } from './types';

/** Categories the owner adds, renames, moves, gives a cover photo or deletes. The POS name of an imported
 *  category is never overwritten: the owner's main-language name is kept in `name_override`, so the next import
 *  still finds the category by its POS name. */

export interface CategoryEdit { names: Partial<Record<GuestLang, string>>; parentId: string | null }

async function srcLang(db: Db, venueId: string): Promise<Lang> {
  const v = await db.prepare('SELECT default_lang FROM venues WHERE id = ?').bind(venueId).first<{ default_lang: string }>();
  return (LANGS as readonly string[]).includes(v?.default_lang ?? '') ? (v!.default_lang as Lang) : 'ka';
}

/** Ids of `id` and everything under it, so a category can't be moved inside itself. */
async function subtree(db: Db, venueId: string, id: string): Promise<Set<string>> {
  const rows = (await db.prepare('SELECT id, parent_id FROM categories WHERE venue_id = ?').bind(venueId).all<{ id: string; parent_id: string | null }>()).results;
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rows) if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) { out.add(r.id); grew = true; }
  }
  return out;
}

async function parentOk(db: Db, venueId: string, parentId: string | null, selfId: string | null): Promise<boolean> {
  if (!parentId) return true;
  const p = await db.prepare('SELECT 1 AS ok FROM categories WHERE id = ? AND venue_id = ?').bind(parentId, venueId).first();
  if (!p) return false;
  return !selfId || !(await subtree(db, venueId, selfId)).has(parentId);
}

export async function createCategory(db: Db, venueId: string, userId: string | null, name: string, parentId: string | null): Promise<string> {
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new Error('name_required');
  if (!(await parentOk(db, venueId, parentId, null))) throw new Error('bad_parent');
  const lang = await srcLang(db, venueId);
  const pos = (await db.prepare('SELECT COALESCE(MAX(position), 0) AS p FROM categories WHERE venue_id = ? AND parent_id IS ?').bind(venueId, parentId).first<{ p: number }>())?.p ?? 0;
  const id = newId('c_');
  await db.batch([
    db.prepare('INSERT INTO categories (id, venue_id, parent_id, position, is_visible, source) VALUES (?, ?, ?, ?, 1, \'admin\')').bind(id, venueId, parentId, pos + 1),
    db.prepare('INSERT INTO category_translations (category_id, venue_id, lang, name, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, 1)')
      .bind(id, venueId, lang, clean, await sourceHash(clean, '')),
    audit(db, venueId, userId, 'category.add', 'category', id, { name: clean, parentId }),
  ]);
  return id;
}

export async function saveCategory(db: Db, venueId: string, userId: string | null, id: string, edit: CategoryEdit): Promise<void> {
  const cat = await db.prepare('SELECT id, source FROM categories WHERE id = ? AND venue_id = ?').bind(id, venueId).first<{ id: string; source: string }>();
  if (!cat) throw new Error('not_found');
  if (!(await parentOk(db, venueId, edit.parentId, id))) throw new Error('bad_parent');
  const lang = await srcLang(db, venueId);
  const rows = (await db.prepare('SELECT lang, name, name_override, reviewed FROM category_translations WHERE category_id = ?').bind(id).all<{ lang: string; name: string; name_override: string | null; reviewed: number }>()).results;
  const posName = rows.find((r) => r.lang === lang)?.name ?? '';
  const srcName = (edit.names[lang] ?? '').trim().slice(0, 80) || posName;
  const v = await db.prepare('SELECT extra_langs FROM venues WHERE id = ?').bind(venueId).first<{ extra_langs: string }>();
  if (!srcName) throw new Error('name_required');
  const cur = rows.find((r) => r.lang === lang);
  const srcChanged = srcName !== (cur ? (cur.name_override || cur.name) : '');
  const hash = await sourceHash(srcName, '');
  const stmts: Stmt[] = [];
  if (cat.source === 'pos' && posName) {
    // keep the POS name for matching; the owner's name shows when it differs
    stmts.push(db.prepare('UPDATE category_translations SET name_override = ?, source_hash = ?, reviewed = 1 WHERE category_id = ? AND lang = ?')
      .bind(srcName === posName ? null : srcName, hash, id, lang));
  } else {
    stmts.push(db.prepare(`INSERT INTO category_translations (category_id, venue_id, lang, name, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, 1)
      ON CONFLICT(category_id, lang) DO UPDATE SET name = excluded.name, name_override = NULL, source_hash = excluded.source_hash, reviewed = 1`)
      .bind(id, venueId, lang, srcName, hash));
  }
  for (const l of venueLangs(parseExtraLangs(v?.extra_langs))) {
    if (l === lang) continue;
    const n = (edit.names[l] ?? '').trim().slice(0, 80);
    const had = rows.find((r) => r.lang === l);
    // untouched: a machine translation stays "auto", and one whose source just changed is translated again
    if (n && had && had.name === n && (had.reviewed === 2 || srcChanged)) continue;
    if (n) {
      stmts.push(db.prepare(`INSERT INTO category_translations (category_id, venue_id, lang, name, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT(category_id, lang) DO UPDATE SET name = excluded.name, source_hash = excluded.source_hash, reviewed = 1`).bind(id, venueId, l, n, hash));
    } else {
      stmts.push(db.prepare('DELETE FROM category_translations WHERE category_id = ? AND lang = ?').bind(id, l));
    }
  }
  stmts.push(db.prepare('UPDATE categories SET parent_id = ? WHERE id = ? AND venue_id = ?').bind(edit.parentId, id, venueId));
  stmts.push(audit(db, venueId, userId, 'category.save', 'category', id, { name: srcName, parentId: edit.parentId }));
  await db.batch(stmts);
}

/** Deletes an empty category. Dishes the POS no longer sends (archived) go with it; a rollback brings both back.
 *  Returns why it can't be deleted, or null when it was. */
export async function deleteCategory(db: Db, venueId: string, userId: string | null, id: string): Promise<string | null> {
  const cat = await db.prepare('SELECT id FROM categories WHERE id = ? AND venue_id = ?').bind(id, venueId).first();
  if (!cat) return 'This category no longer exists.';
  const kids = (await db.prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ? AND venue_id = ?').bind(id, venueId).first<{ n: number }>())?.n ?? 0;
  if (kids) return 'Move or delete the categories inside it first.';
  const live = (await db.prepare('SELECT COUNT(*) AS n FROM items WHERE category_id = ? AND venue_id = ? AND (is_archived = 0 OR removed_at IS NOT NULL)').bind(id, venueId).first<{ n: number }>())?.n ?? 0;
  if (live) return `It still has ${live} dish${live === 1 ? '' : 'es'} (including any in Removed dishes). Move or remove them first.`;
  await db.batch([
    db.prepare('DELETE FROM items WHERE category_id = ? AND venue_id = ? AND is_archived = 1').bind(id, venueId),
    db.prepare('DELETE FROM categories WHERE id = ? AND venue_id = ?').bind(id, venueId),
    audit(db, venueId, userId, 'category.delete', 'category', id),
  ]);
  return null;
}

/** Puts a dish in another category. The POS decides the category of POS dishes again on the next import. */
export async function moveItem(db: Db, venueId: string, userId: string | null, itemId: string, categoryId: string): Promise<boolean> {
  const ok = await db.prepare('SELECT 1 AS ok FROM categories WHERE id = ? AND venue_id = ?').bind(categoryId, venueId).first();
  if (!ok) return false;
  const pos = (await db.prepare('SELECT COALESCE(MAX(position), 0) AS p FROM items WHERE category_id = ? AND venue_id = ?').bind(categoryId, venueId).first<{ p: number }>())?.p ?? 0;
  await db.batch([
    db.prepare('UPDATE items SET category_id = ?, position = ? WHERE id = ? AND venue_id = ?').bind(categoryId, pos + 1, itemId, venueId),
    audit(db, venueId, userId, 'item.move', 'item', itemId, { categoryId }),
  ]);
  return true;
}
