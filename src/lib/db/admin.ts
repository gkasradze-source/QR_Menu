/** Queries behind the admin screens. Every function takes the venue id from the session, never from the request. */
import { sourceHash } from '../hash';
import { newId } from '../ids';
import type { Db, Stmt } from './types';
import { groupBy, readAll } from './read';
import { parseWords, type Words } from '../words';
import { LANGS, parseInfo, parseTheme, type Lang, type Tag, type VenueInfo, type VenueTheme } from './menu';
import { parseExtraLangs, venueLangs, type ExtraLang, type GuestLang } from '../langs';
import { ALLERGENS, isAllergen, type Allergen } from '../features';

/** Per language: the three the menu is written in always, the venue's extra languages when turned on. */
export type PerLang<T> = Record<Lang, T> & Partial<Record<ExtraLang, T>>;

export interface AdminVenue {
  id: string; slug: string; name: string; currency: string; defaultLang: Lang; priceNote: string;
  /** extra guest languages turned on, and every guest language */
  extraLangs: ExtraLang[]; langs: GuestLang[];
  theme: VenueTheme; info: VenueInfo; menuUpdatedAt: string | null;
  /** the owner's guest wording and dish tags */
  words: Words;
}

export async function getVenue(db: Db, venueId: string): Promise<AdminVenue> {
  const v = await db.prepare('SELECT * FROM venues WHERE id = ?').bind(venueId).first<{
    id: string; slug: string; name: string; currency: string; default_lang: string; price_note: string; theme_json: string; info_json: string; menu_updated_at: string | null; extra_langs?: string; words_json?: string;
  }>();
  if (!v) throw new Error('venue_not_found');
  const extraLangs = parseExtraLangs(v.extra_langs);
  return {
    id: v.id, slug: v.slug, name: v.name, currency: v.currency, extraLangs, langs: venueLangs(extraLangs),
    defaultLang: ((LANGS as readonly string[]).includes(v.default_lang) ? v.default_lang : 'ka') as Lang,
    priceNote: v.price_note, theme: parseTheme(v.theme_json), info: parseInfo(v.info_json), menuUpdatedAt: v.menu_updated_at,
    words: parseWords(v.words_json),
  };
}

export function audit(db: Db, venueId: string, userId: string | null, action: string, entity: string, entityId: string, detail: unknown = {}): Stmt {
  return db.prepare('INSERT INTO audit_log (venue_id, user_id, action, entity, entity_id, detail_json) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(venueId, userId, action, entity, entityId, JSON.stringify(detail));
}

/* ---------- the admin's view of the menu ---------- */

export interface AdminPrice {
  id: string;
  /** what guests see: the owner's display label, else the POS label */
  label: string;
  posLabel: string; labelOverride: string | null;
  minor: number; overrideMinor: number | null;
  source: 'pos' | 'admin'; visible: boolean;
}
export interface AdminItem {
  id: string; categoryId: string; posId: string | null; source: 'pos' | 'admin'; position: number;
  name: string; posName: string; nameOverridden: boolean; description: string;
  /** the name to show in lists: in the admin's language when the dish has it, else `name` (the main language) */
  label: string;
  photoKey: string | null; visible: boolean; soldOut: boolean; availableOverride: number | null; isAvailable: boolean;
  prices: AdminPrice[]; tags: Tag[];
  /** the owner ticked "allergens checked": an empty list then means none of the 14 */
  allergensChecked: boolean; allergens: Allergen[]; kcal: number | null;
  /** per non-source language: 'ok' (reviewed) | 'auto' (machine translation of the current text) | 'stale' (source changed) | 'missing' */
  tr: PerLang<'ok' | 'auto' | 'stale' | 'missing' | 'source'>;
  translations: PerLang<{ name: string; description: string; reviewed: boolean } | null>;
}
export interface AdminCategory { id: string; parentId: string | null; name: string; photoKey: string | null; names: PerLang<string>; position: number; visible: boolean; source: string; children: AdminCategory[]; items: AdminItem[] }
export interface AdminMenu { venue: AdminVenue; roots: AdminCategory[]; items: AdminItem[]; categories: Map<string, AdminCategory> }

/** show: the admin's language; category names and dish labels read in it where the menu has them, else in the main language.
 *  onlyItem: load every category but just this one dish (a dish's page and its save don't need the other 150). */
export async function loadAdminMenu(db: Db, venueId: string, show?: string, onlyItem?: string): Promise<AdminMenu> {
  const venue = await getVenue(db, venueId);
  const src = venue.defaultLang;
  // the dish-level reads, for the whole menu or one dish; all seven go to D1 in one batch
  const one = onlyItem !== undefined;
  const itemSql = (sql: string, col: string, order = '') => db.prepare(sql + (one ? ` AND ${col} = ?` : '') + order)
    .bind(...(one ? [venueId, onlyItem] : [venueId]));
  const [cats, catTr, items, itemTr, prices, tags, allergens] = await readAll(db, [
    db.prepare('SELECT id, parent_id, position, is_visible, source, photo_key FROM categories WHERE venue_id = ? ORDER BY position').bind(venueId),
    db.prepare('SELECT category_id AS id, lang, COALESCE(name_override, name) AS name FROM category_translations WHERE venue_id = ?').bind(venueId),
    itemSql('SELECT id, category_id, pos_id, source, position, photo_key, is_visible, is_available, available_override, kcal, allergens_checked FROM items WHERE venue_id = ? AND is_archived = 0', 'id', ' ORDER BY position'),
    itemSql('SELECT item_id AS id, lang, name, name_override, description, source_hash, reviewed FROM item_translations WHERE venue_id = ?', 'item_id'),
    itemSql('SELECT id, item_id, label, label_override, price_minor, override_minor, source, is_visible FROM item_prices WHERE venue_id = ?', 'item_id', ' ORDER BY position'),
    itemSql('SELECT item_id, tag FROM item_tags WHERE venue_id = ?', 'item_id'),
    itemSql('SELECT item_id, allergen FROM item_allergens WHERE venue_id = ?', 'item_id'),
  ]) as [
    { id: string; parent_id: string | null; position: number; is_visible: number; source: string; photo_key: string | null }[],
    { id: string; lang: string; name: string }[],
    { id: string; category_id: string; pos_id: string | null; source: 'pos' | 'admin'; position: number; photo_key: string | null; is_visible: number; is_available: number; available_override: number | null; kcal: number | null; allergens_checked: number }[],
    { id: string; lang: string; name: string; name_override: string | null; description: string; source_hash: string; reviewed: number }[],
    { id: string; item_id: string; label: string; label_override: string | null; price_minor: number; override_minor: number | null; source: 'pos' | 'admin'; is_visible: number }[],
    { item_id: string; tag: Tag }[],
    { item_id: string; allergen: Allergen }[],
  ];
  const trBy = groupBy(itemTr, (r) => r.id);
  const catTrBy = groupBy(catTr, (r) => r.id);
  const priceBy = groupBy(prices.map((p): AdminPrice & { item: string } => ({
    item: p.item_id, id: p.id, label: p.label_override ?? p.label, posLabel: p.label, labelOverride: p.label_override,
    minor: p.price_minor, overrideMinor: p.override_minor, source: p.source, visible: !!p.is_visible,
  })), (p) => p.item);
  const tagBy = groupBy(tags, (t) => t.item_id);
  const allergenBy = groupBy(allergens, (a) => a.item_id);

  const categories = new Map<string, AdminCategory>();
  for (const c of cats) {
    const rows = catTrBy.get(c.id) ?? [];
    const names = Object.fromEntries(venue.langs.map((l) => [l, rows.find((r) => r.lang === l)?.name ?? ''])) as PerLang<string>;
    categories.set(c.id, { id: c.id, parentId: c.parent_id, photoKey: c.photo_key, name: (show && names[show as GuestLang]) || names[src] || rows[0]?.name || '—', names, position: c.position, visible: !!c.is_visible, source: c.source, children: [], items: [] });
  }
  const all: AdminItem[] = [];
  // the source texts' fingerprints, computed side by side
  const hashes = await Promise.all(items.map((i) => {
    const rows = trBy.get(i.id) ?? [];
    const s = rows.find((r) => r.lang === src) ?? rows[0];
    return sourceHash(s ? (s.name_override || s.name) : '', s?.description ?? '');
  }));
  for (const [n, i] of items.entries()) {
    const rows = trBy.get(i.id) ?? [];
    const s = rows.find((r) => r.lang === src) ?? rows[0];
    const name = s ? (s.name_override || s.name) : '';
    const desc = s?.description ?? '';
    const hash = hashes[n]!;
    const tr = {} as AdminItem['tr'];
    const translations = {} as AdminItem['translations'];
    for (const l of venue.langs) {
      const r = rows.find((x) => x.lang === l);
      translations[l] = r ? { name: r.name_override || r.name, description: r.description, reviewed: !!r.reviewed } : null;
      tr[l] = l === src ? 'source' : !r || !r.name ? 'missing' : r.source_hash !== hash || !r.reviewed ? 'stale' : r.reviewed === 2 ? 'auto' : 'ok';
    }
    const item: AdminItem = {
      id: i.id, categoryId: i.category_id, posId: i.pos_id, source: i.source, position: i.position,
      name, label: (show && show !== src && translations[show as GuestLang]?.name) || name, posName: s?.name ?? '', nameOverridden: !!s?.name_override, description: desc,
      photoKey: i.photo_key, visible: !!i.is_visible, isAvailable: !!i.is_available, availableOverride: i.available_override,
      soldOut: !(i.available_override ?? i.is_available), prices: (priceBy.get(i.id) ?? []).map(({ item: _i, ...p }) => p), tags: tagBy.get(i.id)?.map((t) => t.tag) ?? [], tr, translations,
      allergensChecked: !!i.allergens_checked, allergens: ALLERGENS.filter((a) => allergenBy.get(i.id)?.some((x) => x.allergen === a)), kcal: i.kcal ?? null,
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

export interface Health { total: number; withDescription: number; withPhoto: number; translated: Partial<Record<GuestLang, number>>; otherLangs: GuestLang[]; lastImportAt: string | null; importStale: boolean }

export async function menuHealth(db: Db, menu: AdminMenu): Promise<Health> {
  const live = menu.items;
  const otherLangs = menu.venue.langs.filter((l) => l !== menu.venue.defaultLang);
  const translated = Object.fromEntries(menu.venue.langs.map((l) => [l, live.filter((i) => i.tr[l] === 'ok' || i.tr[l] === 'auto' || i.tr[l] === 'source').length])) as Partial<Record<GuestLang, number>>;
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

export type HealthFilter = 'nodesc' | 'nophoto' | `notr-${GuestLang}` | 'soldout' | 'hidden' | 'overridden' | 'noallergens';
export function filterItems(items: AdminItem[], f: string | null): AdminItem[] {
  if (!f) return items;
  if (f === 'nodesc') return items.filter((i) => !i.description.trim());
  if (f === 'nophoto') return items.filter((i) => !i.photoKey);
  if (f === 'soldout') return items.filter((i) => i.soldOut);
  if (f === 'hidden') return items.filter((i) => !i.visible);
  if (f === 'noallergens') return items.filter((i) => !i.allergensChecked);
  if (f === 'overridden') return items.filter((i) => i.nameOverridden || i.prices.some((p) => p.overrideMinor !== null || p.labelOverride !== null));
  const m = /^notr-([a-z]{2})$/.exec(f);
  if (m) return items.filter((i) => { const t = i.tr[m[1] as GuestLang]; return t === 'stale' || t === 'missing'; });
  return items;
}

/* ---------- saving a dish ---------- */

export interface ItemEdit {
  nameOverride: string;          // source language; '' or equal to the POS name clears the override
  description: Partial<Record<GuestLang, string>>;
  names: Partial<Record<GuestLang, string>>;   // non-source languages
  /**
   * Existing sizes, by price id. For a POS size, `label` is the display label ('' or the POS label follows the POS)
   * and `price` the override (null follows the POS). For a size the owner added, they are its own label and price,
   * and a null price removes it. Sizes not listed are left as they are.
   */
  sizes?: Record<string, { label: string; price: number | null; visible: boolean }>;
  /** sizes the owner adds now */
  newSizes?: { label: string; minor: number }[];
  tags: Tag[];
  availability: 'pos' | 'soldout' | 'available';
  visible: boolean;
  /** left out: allergens and calories stay as they are */
  allergens?: { checked: boolean; list: Allergen[] };
  kcal?: number | null;
}

/** Calories as typed by the owner: a whole number 0 to 10000, '' for none; undefined when it isn't a number. */
export function parseKcal(raw: string): number | null | undefined {
  const s = raw.trim().replace(/\s*k?cal$/i, '');
  if (!s) return null;
  if (!/^\d{1,5}$/.test(s)) return undefined;
  const n = Number(s);
  return n <= 10000 ? n : undefined;
}

export async function saveItem(db: Db, venueId: string, userId: string, itemId: string, edit: ItemEdit, extra: Stmt[] = []): Promise<void> {
  const menu = await loadAdminMenu(db, venueId, undefined, itemId);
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
      .bind(override, (edit.description[src] ?? '').trim(), itemId, src, venueId));
  } else {
    stmts.push(db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, name_override, description, reviewed) VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(item_id, lang) DO UPDATE SET name_override = excluded.name_override, description = excluded.description`)
      .bind(itemId, venueId, src, posName || override, nameOv, (edit.description[src] ?? '').trim()));
  }
  const srcName = item.source === 'admin' && override ? override : (nameOv ?? posName);
  const hash = await sourceHash(srcName, (edit.description[src] ?? '').trim());
  for (const l of menu.venue.langs) {
    if (l === src) continue;
    const n = (edit.names[l] ?? '').trim(); const d = (edit.description[l] ?? '').trim();
    if (!n && !d) { stmts.push(db.prepare('DELETE FROM item_translations WHERE item_id = ? AND lang = ? AND venue_id = ?').bind(itemId, l, venueId)); continue; }
    const had = item.translations[l];
    const untouched = !!had && had.name === n && had.description.trim() === d;
    // an untouched machine translation stays "auto"; an untouched one whose source text changed in this save is
    // left out of date, so it gets translated again instead of being marked reviewed against text it doesn't match
    if (untouched && (item.tr[l] === 'auto' || srcName !== item.name || (edit.description[src] ?? '').trim() !== item.description.trim())) continue;
    // saving a translation here is the review: it is marked against the current source text
    stmts.push(db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, ?, 1)
      ON CONFLICT(item_id, lang) DO UPDATE SET name = excluded.name, name_override = NULL, description = excluded.description, source_hash = excluded.source_hash, reviewed = 1`)
      .bind(itemId, venueId, l, n || srcName, d, hash));
  }
  stmts.push(...sizeStatements(db, venueId, item, edit));
  stmts.push(db.prepare('DELETE FROM item_tags WHERE item_id = ? AND venue_id = ?').bind(itemId, venueId));
  // the dish page passes only tags the venue has (built-in or its own)
  for (const t of new Set(edit.tags)) if (/^[a-z0-9]{1,40}$/.test(t)) stmts.push(db.prepare('INSERT INTO item_tags (item_id, venue_id, tag) VALUES (?, ?, ?)').bind(itemId, venueId, t));
  if (edit.allergens) {
    const list = [...new Set(edit.allergens.list.filter(isAllergen))];
    stmts.push(db.prepare('DELETE FROM item_allergens WHERE item_id = ? AND venue_id = ?').bind(itemId, venueId));
    for (const a of list) stmts.push(db.prepare('INSERT INTO item_allergens (item_id, venue_id, allergen) VALUES (?, ?, ?)').bind(itemId, venueId, a));
    // ticking an allergen is checking the dish; an empty list only counts as "none" when the owner says so
    stmts.push(db.prepare('UPDATE items SET allergens_checked = ? WHERE id = ? AND venue_id = ?').bind(edit.allergens.checked || list.length > 0 ? 1 : 0, itemId, venueId));
  }
  if (edit.kcal !== undefined) stmts.push(db.prepare('UPDATE items SET kcal = ? WHERE id = ? AND venue_id = ?').bind(edit.kcal, itemId, venueId));
  const av = edit.availability === 'pos' ? null : edit.availability === 'soldout' ? 0 : 1;
  stmts.push(db.prepare('UPDATE items SET available_override = ?, is_visible = ?, updated_at = ? WHERE id = ? AND venue_id = ?').bind(av, edit.visible ? 1 : 0, now, itemId, venueId));
  stmts.push(audit(db, venueId, userId, 'item.edit', 'item', itemId, { nameOverride: nameOv, availability: edit.availability, visible: edit.visible, tags: edit.tags, allergens: edit.allergens, kcal: edit.kcal }));
  await db.batch([...stmts, ...extra]);
}

/** The statements that save a dish's sizes from the editor. Throws price_required if none would be left. */
export function sizeStatements(db: Db, venueId: string, item: Pick<AdminItem, 'id' | 'prices'>, edit: Pick<ItemEdit, 'sizes' | 'newSizes'>): Stmt[] {
  const stmts: Stmt[] = [];
  let left = 0;
  for (const p of item.prices) {
    const e = edit.sizes?.[p.id];
    if (!e) { left++; continue; }
    const label = e.label.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (p.source === 'pos') {
      const ov = e.price === null || e.price === p.minor ? null : e.price;
      const lov = label && label !== p.posLabel ? label : null;
      stmts.push(db.prepare('UPDATE item_prices SET override_minor = ?, label_override = ?, is_visible = ? WHERE id = ? AND item_id = ? AND venue_id = ?')
        .bind(ov, lov, e.visible ? 1 : 0, p.id, item.id, venueId));
      left++;
    } else if (e.price === null) {
      stmts.push(db.prepare(`DELETE FROM item_prices WHERE id = ? AND item_id = ? AND venue_id = ? AND source = 'admin'`).bind(p.id, item.id, venueId));
    } else {
      stmts.push(db.prepare(`UPDATE item_prices SET label = ?, label_override = NULL, price_minor = ?, override_minor = NULL, is_visible = ? WHERE id = ? AND item_id = ? AND venue_id = ? AND source = 'admin'`)
        .bind(label, e.price, e.visible ? 1 : 0, p.id, item.id, venueId));
      left++;
    }
  }
  const fresh = (edit.newSizes ?? []).filter((n) => Number.isInteger(n.minor) && n.minor >= 0);
  const taken = new Set(item.prices.filter((p) => edit.sizes?.[p.id]?.price !== null || p.source === 'pos').map((p) => p.label.trim().toLowerCase()));
  let pos = item.prices.length;
  for (const n of fresh) {
    const label = n.label.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (taken.has(label.toLowerCase())) throw new Error('size_exists');
    taken.add(label.toLowerCase());
    stmts.push(db.prepare(`INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, position, source) VALUES (?, ?, ?, NULL, ?, ?, ?, 'admin')`)
      .bind(newId('p_'), item.id, venueId, label, n.minor, pos++));
    left++;
  }
  if (!left) throw new Error('price_required');
  return stmts;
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

/* ---------- dishes added by hand ---------- */

export interface ManualItem {
  categoryId: string;
  name: string;                  // in the venue's main language
  description: string;
  prices: { label: string; minor: number }[];
}

/**
 * A dish the owner adds by hand (no POS export, or the POS doesn't have it yet). It is marked source = 'admin':
 * imports never match, change or archive it, and a rollback leaves it as it is (see DECISIONS.md).
 */
export async function createManualItem(db: Db, venueId: string, userId: string | null, m: ManualItem): Promise<string> {
  const name = m.name.trim().slice(0, 160);
  if (!name) throw new Error('name_required');
  const prices = m.prices.filter((p) => Number.isInteger(p.minor) && p.minor >= 0);
  if (!prices.length) throw new Error('price_required');
  const cat = await db.prepare('SELECT id FROM categories WHERE id = ? AND venue_id = ?').bind(m.categoryId, venueId).first<{ id: string }>();
  if (!cat) throw new Error('category_not_found');
  const venue = await getVenue(db, venueId);
  const pos = await db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM items WHERE venue_id = ? AND category_id = ?').bind(venueId, cat.id).first<{ n: number }>();
  const id = newId('i_');
  const stmts: Stmt[] = [
    db.prepare(`INSERT INTO items (id, venue_id, category_id, pos_id, is_available, is_visible, is_archived, missing_syncs, position, source)
      VALUES (?, ?, ?, NULL, 1, 1, 0, 0, ?, 'admin')`).bind(id, venueId, cat.id, pos?.n ?? 0),
    db.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, '', 1)`)
      .bind(id, venueId, venue.defaultLang, name, m.description.trim().slice(0, 1000)),
    ...prices.map((p, n) => db.prepare(`INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, position, source) VALUES (?, ?, ?, NULL, ?, ?, ?, 'admin')`)
      .bind(newId('p_'), id, venueId, p.label.trim().slice(0, 40), p.minor, n)),
    db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(new Date().toISOString(), venueId),
    audit(db, venueId, userId, 'item.create', 'item', id, { name, prices }),
  ];
  await db.batch(stmts);
  return id;
}

/** Prices of a hand-added dish are the owner's own, so they are edited directly (there is no POS value to override). */
export async function setManualPrices(db: Db, venueId: string, itemId: string, prices: { id?: string | undefined; label: string; minor: number }[], userId: string | null = null): Promise<void> {
  await db.batch(await manualPriceStatements(db, venueId, userId, itemId, prices));
}

/** The statements behind setManualPrices, so the dish editor can save them in the same batch as the rest. */
export async function manualPriceStatements(db: Db, venueId: string, userId: string | null, itemId: string, prices: { id?: string | undefined; label: string; minor: number }[]): Promise<Stmt[]> {
  const it = await db.prepare(`SELECT source FROM items WHERE id = ? AND venue_id = ?`).bind(itemId, venueId).first<{ source: string }>();
  if (it?.source !== 'admin') throw new Error('not_manual');
  const clean = prices.filter((p) => Number.isInteger(p.minor) && p.minor >= 0);
  if (!clean.length) throw new Error('price_required');
  // keep a price's id only if it already belongs to this dish (ids come back from the form)
  const own = new Set((await db.prepare('SELECT id FROM item_prices WHERE item_id = ? AND venue_id = ?').bind(itemId, venueId).all<{ id: string }>()).results.map((r) => r.id));
  return [
    db.prepare('DELETE FROM item_prices WHERE item_id = ? AND venue_id = ?').bind(itemId, venueId),
    ...clean.map((p, n) => db.prepare(`INSERT INTO item_prices (id, item_id, venue_id, pos_id, label, price_minor, position, source) VALUES (?, ?, ?, NULL, ?, ?, ?, 'admin')`)
      .bind(p.id && own.has(p.id) ? p.id : newId('p_'), itemId, venueId, p.label.trim().slice(0, 40), p.minor, n)),
    db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(new Date().toISOString(), venueId),
    audit(db, venueId, userId, 'item.prices', 'item', itemId, { prices: clean.map((p) => ({ label: p.label, minor: p.minor })) }),
  ];
}

/**
 * Removing a dish takes it off the menu and marks it as removed by the owner. It works for any dish: an import
 * that still has a removed POS dish leaves it off the menu, and a rollback doesn't bring it back. The owner can
 * restore it from Removed dishes. Nothing is deleted, so history and rollback stay intact.
 */
export async function removeItem(db: Db, venueId: string, userId: string | null, itemId: string): Promise<boolean> {
  const it = await db.prepare(`SELECT id FROM items WHERE id = ? AND venue_id = ? AND is_archived = 0`).bind(itemId, venueId).first<{ id: string }>();
  if (!it) return false;
  const now = new Date().toISOString();
  await db.batch([
    db.prepare('UPDATE items SET is_archived = 1, removed_at = ?, updated_at = ? WHERE id = ? AND venue_id = ?').bind(now, now, itemId, venueId),
    db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(now, venueId),
    audit(db, venueId, userId, 'item.delete', 'item', itemId),
  ]);
  return true;
}

/** Kept for callers that only remove dishes added by hand. */
export async function archiveManualItem(db: Db, venueId: string, userId: string | null, itemId: string): Promise<boolean> {
  const it = await db.prepare(`SELECT source FROM items WHERE id = ? AND venue_id = ? AND is_archived = 0`).bind(itemId, venueId).first<{ source: string }>();
  if (it?.source !== 'admin') return false;
  return removeItem(db, venueId, userId, itemId);
}

/** Puts a dish the owner removed back on the menu, where it was. */
export async function restoreItem(db: Db, venueId: string, userId: string | null, itemId: string): Promise<boolean> {
  const it = await db.prepare(`SELECT id FROM items WHERE id = ? AND venue_id = ? AND removed_at IS NOT NULL`).bind(itemId, venueId).first<{ id: string }>();
  if (!it) return false;
  const now = new Date().toISOString();
  await db.batch([
    db.prepare('UPDATE items SET is_archived = 0, removed_at = NULL, missing_syncs = 0, updated_at = ? WHERE id = ? AND venue_id = ?').bind(now, itemId, venueId),
    db.prepare('UPDATE venues SET menu_updated_at = ? WHERE id = ?').bind(now, venueId),
    audit(db, venueId, userId, 'item.restore', 'item', itemId),
  ]);
  return true;
}

export interface RemovedItem { id: string; name: string; categoryId: string; source: 'pos' | 'admin'; removedAt: string }

/** Dishes the owner removed, newest first. */
/** show: the admin's language, used where the dish has a name in it */
export async function removedItems(db: Db, venueId: string, lang: Lang, show: string = lang): Promise<RemovedItem[]> {
  const rows = await db.prepare(
    `SELECT i.id, i.category_id, i.source, i.removed_at,
            COALESCE(NULLIF(COALESCE(s.name_override, s.name), ''), t.name_override, t.name, '') AS name
       FROM items i LEFT JOIN item_translations t ON t.item_id = i.id AND t.lang = ?
            LEFT JOIN item_translations s ON s.item_id = i.id AND s.lang = ?
      WHERE i.venue_id = ? AND i.removed_at IS NOT NULL ORDER BY i.removed_at DESC LIMIT 500`,
  ).bind(lang, show, venueId).all<{ id: string; category_id: string; source: 'pos' | 'admin'; removed_at: string; name: string }>();
  return rows.results.map((r) => ({ id: r.id, name: r.name, categoryId: r.category_id, source: r.source, removedAt: r.removed_at }));
}

/* ---------- scans ---------- */

export interface ScanOverview {
  days: { day: string; n: number }[];          // oldest first, every day in the window (zeros included)
  total: number;
  previousTotal: number;                       // the window before, for a simple trend
  byLang: { lang: string; n: number }[];
  byTable: { label: string | null; n: number }[];   // '' = the venue-wide code, null = a deleted code
}

/** Georgia is UTC+4 all year; scan days are stored in that zone (see /t/[code]). */
export const georgiaDay = (d: Date) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10);

export async function scanOverview(db: Db, venueId: string, windowDays = 14, now = new Date()): Promise<ScanOverview> {
  const today = georgiaDay(now);
  const dayAt = (k: number) => georgiaDay(new Date(now.getTime() - k * 86400_000));
  const from = dayAt(windowDays - 1), prevFrom = dayAt(windowDays * 2 - 1), prevTo = dayAt(windowDays);
  const [perDay, prev, langs, tables] = await Promise.all([
    db.prepare('SELECT day, COUNT(*) AS n FROM scan_events WHERE venue_id = ? AND day >= ? AND day <= ? GROUP BY day').bind(venueId, from, today).all<{ day: string; n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM scan_events WHERE venue_id = ? AND day >= ? AND day <= ?').bind(venueId, prevFrom, prevTo).first<{ n: number }>(),
    db.prepare('SELECT lang, COUNT(*) AS n FROM scan_events WHERE venue_id = ? AND day >= ? AND day <= ? GROUP BY lang ORDER BY n DESC').bind(venueId, from, today).all<{ lang: string; n: number }>(),
    db.prepare(`SELECT CASE WHEN t.id IS NULL THEN NULL ELSE t.label END AS label, COUNT(*) AS n FROM scan_events s LEFT JOIN tables t ON t.id = s.table_id
      WHERE s.venue_id = ? AND s.day >= ? AND s.day <= ? GROUP BY s.table_id ORDER BY n DESC LIMIT 5`).bind(venueId, from, today).all<{ label: string | null; n: number }>(),
  ]);
  const by = new Map(perDay.results.map((r) => [r.day, r.n]));
  const days = Array.from({ length: windowDays }, (_, k) => { const d = dayAt(windowDays - 1 - k); return { day: d, n: by.get(d) ?? 0 }; });
  return {
    days, total: days.reduce((s, d) => s + d.n, 0), previousTotal: prev?.n ?? 0,
    byLang: langs.results.filter((r) => r.n > 0), byTable: tables.results,
  };
}

/* ---------- getting started ---------- */

export interface SetupStep { id: 'menu' | 'photos' | 'info' | 'look' | 'qr'; done: boolean }

/** What a new owner should do first, worked out from the venue's own data, so the list empties itself. */
export async function setupSteps(db: Db, venueId: string, health: Health, venue: AdminVenue): Promise<SetupStep[]> {
  const [imports, manual, tables, scans] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM sync_runs WHERE venue_id = ? AND kind = 'import' AND status = 'applied'`).bind(venueId).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM items WHERE venue_id = ? AND source = 'admin' AND is_archived = 0`).bind(venueId).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM tables WHERE venue_id = ?`).bind(venueId).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM scan_events WHERE venue_id = ?`).bind(venueId).first<{ n: number }>(),
  ]);
  const look = await db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE venue_id = ? AND action IN ('venue.look', 'venue.logo')`).bind(venueId).first<{ n: number }>();
  const i = venue.info;
  return [
    { id: 'menu', done: (imports?.n ?? 0) > 0 || (manual?.n ?? 0) > 0 },
    { id: 'photos', done: health.total > 0 && health.withPhoto / health.total >= 0.25 },
    { id: 'info', done: !!(i.hours || i.address || i.phone || i.wifi) },
    { id: 'look', done: (look?.n ?? 0) > 0 || !!venue.theme.logoKey },
    { id: 'qr', done: (tables?.n ?? 0) > 0 && (scans?.n ?? 0) > 0 },
  ];
}

/**
 * The picture guests see for a category, picked the way the guest page picks it: the owner's cover photo,
 * else the first dish photo inside it (its own dishes first, then its sub-categories, in menu order).
 * `from` is the dish whose photo stands in, so the admin can say where an automatic picture comes from.
 */
export function photoInUse(c: AdminCategory): { key: string; from: AdminItem | null } | null {
  if (c.photoKey) return { key: c.photoKey, from: null };
  const find = (x: AdminCategory): AdminItem | null => {
    const own = x.items.find((i) => i.visible && i.photoKey);
    if (own) return own;
    for (const ch of x.children) { if (!ch.visible) continue; const hit = find(ch); if (hit) return hit; }
    return null;
  };
  const it = find(c);
  return it ? { key: it.photoKey!, from: it } : null;
}
