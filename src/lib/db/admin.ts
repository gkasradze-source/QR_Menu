/** Queries behind the admin screens. Every function takes the venue id from the session, never from the request. */
import { sourceHash } from '../hash';
import type { Db, Stmt } from './types';
import { LANGS, TAGS, parseInfo, parseTheme, type Lang, type Tag, type VenueInfo, type VenueTheme } from './menu';

export interface AdminVenue {
  id: string; slug: string; name: string; currency: string; defaultLang: Lang; priceNote: string;
  theme: VenueTheme; info: VenueInfo; menuUpdatedAt: string | null;
}

export async function getVenue(db: Db, venueId: string): Promise<AdminVenue> {
  const v = await db.prepare('SELECT * FROM venues WHERE id = ?').bind(venueId).first<{
    id: string; slug: string; name: string; currency: string; default_lang: string; price_note: string; theme_json: string; info_json: string; menu_updated_at: string | null;
  }>();
  if (!v) throw new Error('venue_not_found');
  return {
    id: v.id, slug: v.slug, name: v.name, currency: v.currency,
    defaultLang: ((LANGS as readonly string[]).includes(v.default_lang) ? v.default_lang : 'ka') as Lang,
    priceNote: v.price_note, theme: parseTheme(v.theme_json), info: parseInfo(v.info_json), menuUpdatedAt: v.menu_updated_at,
  };
}

export function audit(db: Db, venueId: string, userId: string | null, action: string, entity: string, entityId: string, detail: unknown = {}): Stmt {
  return db.prepare('INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(venueId, userId, action, entity, entityId, JSON.stringify(detail));
}

/* ---------- the admin's view of the menu ---------- */

export interface AdminPrice { id: string; label: string; minor: number; overrideMinor: number | null }
export interface AdminItem {
  id: string; categoryId: string; posId: string | null; source: 'pos' | 'admin'; position: number;
  name: string; posName: string; nameOverridden: boolean; description: string;
  photoKey: string | null; visible: boolean; soldOut: boolean; availableOverride: number | null; isAvailable: boolean;
  prices: AdminPrice[]; tags: Tag[];
  /** per non-source language: 'ok' | 'stale' (source changed since review) | 'missing' */
  tr: Record<Lang, 'ok' | 'stale' | 'missing' | 'source'>;
  translations: Record<Lang, { name: string; description: string; reviewed: boolean } | null>;
}
export interface AdminCategory { id: string; parentId: string | null; name: string; names: Record<Lang, string>; position: number; visible: boolean; source: string; children: AdminCategory[]; items: AdminItem[] }
export interface AdminMenu { venue: AdminVenue; roots: AdminCategory[]; items: AdminItem[]; categories: Map<string, AdminCategory> }

export async function loadAdminMenu(db: Db, venueId: string): Promise<AdminMenu> {
  const venue = await getVenue(db, venueId);
  const src = venue.defaultLang;
  const [cats, catTr, items, itemTr, prices, tags] = await Promise.all([
    db.prepare('SELECT id, parent_id, position, is_visible, source FROM categories WHERE venue_id = ? ORDER BY position').bind(venueId)
      .all<{ id: string; parent_id: string | null; position: number; is_visible: number; source: string }>(),
    db.prepare('SELECT category_id AS id, lang, name FROM category_translations WHERE venue_id = ?').bind(venueId).all<{ id: string; lang: string; name: string }>(),
    db.prepare('SELECT id, category_id, pos_id, source, position, photo_key, is_visible, is_available, available_override FROM items WHERE venue_id = ? AND is_archived = 0 ORDER BY position').bind(venueId)
      .all<{ id: string; category_id: string; pos_id: string | null; source: 'pos' | 'admin'; position: number; photo_key: string | null; is_visible: number; is_available: number; available_override: number | null }>(),
    db.prepare('SELECT item_id AS id, lang, name, name_override, description, source_hash, reviewed FROM item_translations WHERE venue_id = ?').bind(venueId)
      .all<{ id: string; lang: string; name: string; name_override: string | null; description: string; source_hash: string; reviewed: number }>(),
    db.prepare('SELECT id, item_id, label, price_minor, override_minor FROM item_prices WHERE venue_id = ? ORDER BY position').bind(venueId)
      .all<{ id: string; item_id: string; label: string; price_minor: number; override_minor: number | null }>(),
    db.prepare('SELECT item_id, tag FROM item_tags WHERE venue_id = ?').bind(venueId).all<{ item_id: string; tag: Tag }>(),
  ]);
  const group = <T extends { id: string }>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(r.id, [...(m.get(r.id) ?? []), r]); return m; };
  const trBy = group(itemTr.results);
  const catTrBy = group(catTr.results);
  const priceBy = new Map<string, AdminPrice[]>();
  for (const p of prices.results) priceBy.set(p.item_id, [...(priceBy.get(p.item_id) ?? []), { id: p.id, label: p.label, minor: p.price_minor, overrideMinor: p.override_minor }]);
  const tagBy = new Map<string, Tag[]>();
  for (const t of tags.results) tagBy.set(t.item_id, [...(tagBy.get(t.item_id) ?? []), t.tag]);

  const categories = new Map<string, AdminCategory>();
  for (const c of cats.results) {
    const rows = catTrBy.get(c.id) ?? [];
    const names = Object.fromEntries(LANGS.map((l) => [l, rows.find((r) => r.lang === l)?.name ?? ''])) as Record<Lang, string>;
    categories.set(c.id, { id: c.id, parentId: c.parent_id, name: names[src] || rows[0]?.name || '—', names, position: c.position, visible: !!c.is_visible, source: c.source, children: [], items: [] });
  }
  const all: AdminItem[] = [];
  for (const i of items.results) {
    const rows = trBy.get(i.id) ?? [];
    const s = rows.find((r) => r.lang === src) ?? rows[0];
    const name = s ? (s.name_override || s.name) : '';
    const desc = s?.description ?? '';
    const hash = await sourceHash(name, desc);
    const tr = {} as AdminItem['tr'];
    const translations = {} as AdminItem['translations'];
    for (const l of LANGS) {
      const r = rows.find((x) => x.lang === l);
      translations[l] = r ? { name: r.name_override || r.name, description: r.description, reviewed: !!r.reviewed } : null;
      tr[l] = l === src ? 'source' : !r || !r.name ? 'missing' : r.reviewed && r.source_hash === hash ? 'ok' : 'stale';
    }
    const item: AdminItem = {
      id: i.id, categoryId: i.category_id, posId: i.pos_id, source: i.source, position: i.position,
      name, posName: s?.name ?? '', nameOverridden: !!s?.name_override, description: desc,
      photoKey: i.photo_key, visible: !!i.is_visible, isAvailable: !!i.is_available, availableOverride: i.available_override,
      soldOut: !(i.available_override ?? i.is_available), prices: priceBy.get(i.id) ?? [], tags: tagBy.get(i.id) ?? [], tr, translations,
    };
    all.push(item);
    categories.get(i.category_id)?.items.push(item);
  }
  const roots: AdminCategory[] = [];
  for (const c of categories.values()) {
    const p = c.parentId ? categories.get(c.parentId) : undefined;
    if (p) p.children.push(c); else roots.push(c);
  }
  return { venue, roots, items: all, categories };
}

export function categoryPath(menu: AdminMenu, id: string): string[] {
  const out: string[] = []; let c = menu.categories.get(id); let g = 0;
  while (c && g++ < 10) { out.unshift(c.name); c = c.parentId ? menu.categories.get(c.parentId) : undefined; }
  return out;
}

/* ---------- menu health ---------- */

export interface Health { total: number; withDescription: number; withPhoto: number; translated: Record<Lang, number>; otherLangs: Lang[]; lastImportAt: string | null; importStale: boolean }

export async function menuHealth(db: Db, menu: AdminMenu): Promise<Health> {
  const live = menu.items;
  const otherLangs = LANGS.filter((l) => l !== menu.venue.defaultLang);
  const translated = Object.fromEntries(LANGS.map((l) => [l, live.filter((i) => i.tr[l] === 'ok' || i.tr[l] === 'source').length])) as Record<Lang, number>;
  const last = await db.prepare(`SELECT MAX(applied_at) AS at FROM sync_runs WHERE venue_id = ? AND kind = 'import' AND status = 'applied'`).bind(menu.venue.id).first<{ at: string | null }>();
  const lastImportAt = last?.at ?? null;
  return {
    total: live.length,
    withDescription: live.filter((i) => i.description.trim() !== '').length,
    withPhoto: live.filter((i) => !!i.photoKey).length,
    translated, otherLangs, lastImportAt,
    importStale: !lastImportAt || Date.now() - new Date(lastImportAt).getTime() > 7 * 86400_000,
  };
}

export type HealthFilter = 'nodesc' | 'nophoto' | `notr-${Lang}` | 'soldout' | 'hidden' | 'overridden';
export function filterItems(items: AdminItem[], f: string | null): AdminItem[] {
  if (!f) return items;
  if (f === 'nodesc') return items.filter((i) => !i.description.trim());
  if (f === 'nophoto') return items.filter((i) => !i.photoKey);
  if (f === 'soldout') return items.filter((i) => i.soldOut);
  if (f === 'hidden') return items.filter((i) => !i.visible);
  if (f === 'overridden') return items.filter((i) => i.nameOverridden || i.prices.some((p) => p.overrideMinor !== null));
  const m = /^notr-(ka|en|ru)$/.exec(f);
  if (m) return items.filter((i) => i.tr[m[1] as Lang] !== 'ok' && i.tr[m[1] as Lang] !== 'source');
  return items;
}

/* ---------- saving a dish ---------- */

export interface ItemEdit {
  nameOverride: string;          // source language; '' or equal to the POS name clears the override
  description: Record<Lang, string>;
  names: Record<Lang, string>;   // non-source languages
  priceOverrides: Record<string, number | null>; // price id -> override (null clears)
  tags: Tag[];
  availability: 'pos' | 'soldout' | 'available';
  visible: boolean;
}

export async function saveItem(db: Db, venueId: string, userId: string, itemId: string, edit: ItemEdit): Promise<void> {
  const menu = await loadAdminMenu(db, venueId);
  const item = menu.items.find((i) => i.id === itemId);
  if (!item) throw new Error('item_not_found');
  const src = menu.venue.defaultLang;
  const stmts: Stmt[] = [];
  const now = new Date().toISOString();
  const override = edit.nameOverride.trim();
  const posName = item.posName;
  const nameOv = override && override !== posName ? override : null;
  // admin-created dishes have no POS name, so their name is the plain value
  if (item.source === 'admin' && override) {
    stmts.push(db.prepare('UPDATE item_translations SET name = ?, name_override = NULL, description = ? WHERE item_id = ? AND lang = ? AND venue_id = ?')
      .bind(override, edit.description[src].trim(), itemId, src, venueId));
  } else {
    stmts.push(db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, name_override, description, reviewed) VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(item_id, lang) DO UPDATE SET name_override = excluded.name_override, description = excluded.description`)
      .bind(itemId, venueId, src, posName || override, nameOv, edit.description[src].trim()));
  }
  const srcName = item.source === 'admin' && override ? override : (nameOv ?? posName);
  const hash = await sourceHash(srcName, edit.description[src].trim());
  for (const l of LANGS) {
    if (l === src) continue;
    const n = (edit.names[l] ?? '').trim(); const d = (edit.description[l] ?? '').trim();
    if (!n && !d) { stmts.push(db.prepare('DELETE FROM item_translations WHERE item_id = ? AND lang = ? AND venue_id = ?').bind(itemId, l, venueId)); continue; }
    // saving a translation here is the review: it is marked against the current source text
    stmts.push(db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(item_id, lang) DO UPDATE SET name = excluded.name, name_override = NULL, description = excluded.description, source_hash = excluded.source_hash, reviewed = 1`)
      .bind(itemId, venueId, l, n || srcName, d, hash));
  }
  for (const p of item.prices) {
    if (!(p.id in edit.priceOverrides)) continue;
    const ov = edit.priceOverrides[p.id] ?? null;
    stmts.push(db.prepare('UPDATE item_prices SET override_minor = ? WHERE id = ? AND item_id = ? AND venue_id = ?').bind(ov === p.minor ? null : ov, p.id, itemId, venueId));
  }
  stmts.push(db.prepare('DELETE FROM item_tags WHERE item_id = ? AND venue_id = ?').bind(itemId, venueId));
  for (const t of edit.tags) if ((TAGS as readonly string[]).includes(t)) stmts.push(db.prepare('INSERT INTO item_tags (item_id, venue_id, tag) VALUES (?, ?, ?)').bind(itemId, venueId, t));
  const av = edit.availability === 'pos' ? null : edit.availability === 'soldout' ? 0 : 1;
  stmts.push(db.prepare('UPDATE items SET available_override = ?, is_visible = ?, updated_at = ? WHERE id = ? AND venue_id = ?').bind(av, edit.visible ? 1 : 0, now, itemId, venueId));
  stmts.push(audit(db, venueId, userId, 'item.edit', 'item', itemId, { nameOverride: nameOv, availability: edit.availability, visible: edit.visible, tags: edit.tags }));
  await db.batch(stmts);
}

/** Move a row one step within its siblings by swapping positions with its neighbour. */
export async function moveRow(db: Db, venueId: string, table: 'items' | 'categories', id: string, dir: -1 | 1): Promise<void> {
  const parentCol = table === 'items' ? 'category_id' : 'parent_id';
  const row = await db.prepare(`SELECT id, ${parentCol} AS parent, position FROM ${table} WHERE id = ? AND venue_id = ?`).bind(id, venueId).first<{ id: string; parent: string | null; position: number }>();
  if (!row) return;
  const extra = table === 'items' ? ' AND is_archived = 0' : '';
  const sibs = (await db.prepare(`SELECT id, position FROM ${table} WHERE venue_id = ? AND ${parentCol} IS ?${extra} ORDER BY position, id`).bind(venueId, row.parent).all<{ id: string; position: number }>()).results;
  const idx = sibs.findIndex((s) => s.id === id);
  const j = idx + dir;
  if (idx < 0 || j < 0 || j >= sibs.length) return;
  [sibs[idx], sibs[j]] = [sibs[j]!, sibs[idx]!];
  // renumber the whole sibling list so equal positions can't stall a move
  await db.batch(sibs.map((s, n) => db.prepare(`UPDATE ${table} SET position = ? WHERE id = ? AND venue_id = ?`).bind(n, s.id, venueId)));
}
