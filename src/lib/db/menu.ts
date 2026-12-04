import { sourceHash } from '../hash';
import { listSizesStmt, sizeKey, sizeTexts, sizesFromRows } from './venue-sizes';
import { groupBy, readAll } from './read';
import type { Db } from './types';
import { parseFeatures, type Allergen, type Features } from '../features';
import { parseHome, type HomeConfig } from '../home';
import { cleanInfoTr, parseWords, type InfoTr, type Words } from '../words';

import { LANGS, isExtra, parseExtraLangs, venueLangs, type ExtraLang, type GuestLang, type Lang } from '../langs';
export { LANGS, type Lang };
export { BUILTIN_TAGS as TAGS } from '../words';
/** a built-in tag (vegan, spicy, ...) or one of the venue's own (c + id); see src/lib/words.ts */
export type Tag = string;

/** Stored in venues.theme_json. The look itself (light/dark, colours, fonts) lives in home_json (src/lib/home.ts).
 *  logoW/logoH: pixel size of the stored logo (for layout without jumps). logoHasName: the logo already shows the name, so guests see the logo in place of the text name. logoPlate: a white backing so a dark logo shows on the dark look. */
export interface VenueTheme { photos: boolean; logoKey?: string; logoW?: number; logoH?: number; logoHasName?: boolean; logoPlate?: boolean;
  /** the name under the icon when a guest adds the menu to the phone's home screen; unset = the first 12 letters of the name */
  appName?: string }
/** tr: the price note, hours and address in other languages (the plain fields are the main language) */
export interface VenueInfo { hours?: string; address?: string; phone?: string; wifi?: string; wifiPassword?: string; mapUrl?: string; tr?: InfoTr }

export interface VenueRow {
  id: string; slug: string; name: string; currency: string; default_lang: string;
  theme_json: string; info_json: string; price_note: string; menu_updated_at: string | null; extra_langs?: string; features_json?: string; home_json?: string; words_json?: string;
}

export function parseTheme(json: string): VenueTheme {
  const t = safeJson<Partial<VenueTheme>>(json, {});
  const dim = (n: unknown) => (typeof n === 'number' && n >= 1 && n <= 4096 ? Math.round(n) : undefined);
  const logo = t.logoKey && /^l\/[a-f0-9]{16,64}\.webp$/.test(t.logoKey)
    ? { logoKey: t.logoKey, logoW: dim(t.logoW) ?? 192, logoH: dim(t.logoH) ?? 192, logoHasName: t.logoHasName === true, logoPlate: t.logoPlate === true }
    : {};
  // older venues also stored a version name (style), an accent and a featured dish: the light/dark look replaced them
  return { photos: t.photos !== false, ...logo,
    ...(typeof t.appName === 'string' && t.appName.trim() ? { appName: t.appName.trim().slice(0, 30) } : {}) };
}
export function parseInfo(json: string): VenueInfo {
  const i = safeJson<VenueInfo>(json, {});
  const tr = cleanInfoTr(i.tr);
  return { ...i, tr };
}
export function safeJson<T>(s: string | null | undefined, fallback: T): T {
  try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; }
}

/** Text per language. Missing or stale languages fall back to the source language. */
export type Texts = Record<Lang, string> & Partial<Record<ExtraLang, string>>;

export interface PublicPrice { label: Texts; minor: number }
export interface PublicItem {
  id: string; name: Texts; description: Texts; prices: PublicPrice[]; tags: Tag[];
  photo: string | null; soldOut: boolean;
  /** null: the owner hasn't checked this dish's allergens; [] means none of the 14 */
  allergens: Allergen[] | null;
  kcal: number | null;
}
export interface PublicCategory { id: string; name: Texts; photo?: string | null; items: PublicItem[]; children: PublicCategory[]; count: number }
export interface PublicMenu {
  venue: { id: string; slug: string; name: string; currency: string; defaultLang: Lang; langs: GuestLang[]; priceNote: string; updatedAt: string | null; theme: VenueTheme; info: VenueInfo; features: Features; home: HomeConfig; words: Words };
  sections: PublicCategory[];
  itemCount: number;
}

interface TrRow { id: string; lang: string; name: string; name_override: string | null; description: string; source_hash: string; reviewed: number }

/**
 * Builds the guest menu. A translation is served only if a person reviewed it
 * and it was made from the current source text; otherwise the source shows.
 */
export async function loadPublicMenu(db: Db, slug: string): Promise<PublicMenu | null> {
  const v = await db.prepare('SELECT * FROM venues WHERE slug = ?').bind(slug).first<VenueRow>();
  if (!v) return null;
  const src = (LANGS as readonly string[]).includes(v.default_lang) ? (v.default_lang as Lang) : 'ka';
  const langs = venueLangs(parseExtraLangs(v.extra_langs));
  // one round trip for the whole menu (D1 batch), each table read through its venue_id index (migration 0013)
  const [catRows, catTrRows, itemRows, itemTrRows, priceRows, tagRows, allergenRows, sizeRows] = await readAll(db, [
    db.prepare('SELECT id, parent_id, position, photo_key FROM categories WHERE venue_id = ? AND is_visible = 1 ORDER BY position').bind(v.id),
    db.prepare('SELECT category_id AS id, lang, name, name_override, description, source_hash, reviewed FROM category_translations WHERE venue_id = ?').bind(v.id),
    db.prepare(`SELECT id, category_id, is_available, available_override, photo_key, position, kcal, allergens_checked FROM items
                 WHERE venue_id = ? AND is_visible = 1 AND is_archived = 0 ORDER BY position`).bind(v.id),
    db.prepare('SELECT item_id AS id, lang, name, name_override, description, source_hash, reviewed FROM item_translations WHERE venue_id = ?').bind(v.id),
    // a size the owner took off the menu isn't sent; a dish with every size off isn't shown
    db.prepare('SELECT item_id, COALESCE(label_override, label) AS label, price_minor, override_minor FROM item_prices WHERE venue_id = ? AND is_visible = 1 ORDER BY position').bind(v.id),
    db.prepare('SELECT item_id, tag FROM item_tags WHERE venue_id = ?').bind(v.id),
    db.prepare('SELECT item_id, allergen FROM item_allergens WHERE venue_id = ?').bind(v.id),
    listSizesStmt(db, v.id),
  ]);
  const cats = catRows as { id: string; parent_id: string | null; position: number; photo_key: string | null }[];
  const items = itemRows as { id: string; category_id: string; is_available: number; available_override: number | null; photo_key: string | null; position: number; kcal: number | null; allergens_checked: number }[];
  const prices = priceRows as { item_id: string; label: string; price_minor: number; override_minor: number | null }[];

  // texts per language; the source text's fingerprint says whether a translation is still current
  const texts = async (rows: TrRow[] | undefined): Promise<{ name: Texts; description: Texts }> => {
    const by = new Map((rows ?? []).map((r) => [r.lang, r]));
    const s = by.get(src) ?? rows?.[0];
    const srcName = s ? (s.name_override || s.name) : '';
    const srcDesc = s?.description ?? '';
    const hash = await sourceHash(srcName, srcDesc);
    const name = {} as Texts; const description = {} as Texts;
    for (const l of langs) {
      const r = by.get(l);
      const fresh = l === src || (r && r.reviewed >= 1 && r.source_hash === hash);
      // an extra language not translated yet falls back to English, which more visitors read than Georgian
      name[l] = fresh && r ? (r.name_override || r.name) : isExtra(l) ? name.en : srcName;
      description[l] = fresh && r && r.description ? r.description : isExtra(l) ? description.en : srcDesc;
    }
    return { name, description };
  };
  const catTexts = groupBy(catTrRows as TrRow[], (r) => r.id);
  const itemTexts = groupBy(itemTrRows as TrRow[], (r) => r.id);
  const own = new Map(sizesFromRows(sizeRows ?? []).map((z) => [sizeKey(z.label), z]));
  const pricesBy = groupBy(prices, (p) => p.item_id);
  const tagsBy = groupBy(tagRows as { item_id: string; tag: Tag }[], (t) => t.item_id);
  const allergensBy = groupBy(allergenRows as { item_id: string; allergen: Allergen }[], (a) => a.item_id);

  // the fingerprints are computed side by side, not one after another
  const shown = items.filter((i) => pricesBy.has(i.id)); // an item with no price is not shown to guests
  const [itemT, catT] = await Promise.all([
    Promise.all(shown.map((i) => texts(itemTexts.get(i.id)))),
    Promise.all(cats.map((c) => texts(catTexts.get(c.id)))),
  ]);
  const itemsByCat = new Map<string, PublicItem[]>();
  shown.forEach((i, n) => {
    const t = itemT[n]!;
    const avail = i.available_override ?? i.is_available;
    const item: PublicItem = {
      id: i.id, name: t.name, description: t.description,
      prices: pricesBy.get(i.id)!.map((p) => ({ label: sizeTexts(p.label, own), minor: p.override_minor ?? p.price_minor })),
      tags: tagsBy.get(i.id)?.map((x) => x.tag) ?? [],
      photo: i.photo_key, soldOut: !avail,
      allergens: i.allergens_checked ? allergensBy.get(i.id)?.map((x) => x.allergen) ?? [] : null, kcal: i.kcal ?? null,
    };
    const list = itemsByCat.get(i.category_id);
    if (list) list.push(item); else itemsByCat.set(i.category_id, [item]);
  });

  const nodes = new Map<string, PublicCategory & { parent: string | null; position: number }>();
  cats.forEach((c, n) => {
    const t = catT[n]!;
    nodes.set(c.id, { id: c.id, name: t.name, photo: c.photo_key, items: itemsByCat.get(c.id) ?? [], children: [], count: 0, parent: c.parent_id, position: c.position });
  });
  const roots: (PublicCategory & { parent: string | null })[] = [];
  for (const n of nodes.values()) {
    const p = n.parent ? nodes.get(n.parent) : undefined;
    if (p) p.children.push(n); else if (!n.parent) roots.push(n);
  }
  const count = (c: PublicCategory): number => (c.count = c.items.length + c.children.reduce((s, ch) => s + count(ch), 0));
  roots.forEach(count);
  const strip = (c: PublicCategory): PublicCategory => ({ id: c.id, name: c.name, photo: c.photo ?? null, items: c.items, count: c.count, children: c.children.filter((x) => x.count > 0 || x.children.length > 0).map(strip) });
  // an empty section is not shown: a "soon" tile reads as broken, and a section left empty by a rollback
  // (or with every dish hidden) would otherwise stay on the opening screen
  const sections = roots.filter((c) => c.count > 0).map(strip);
  const theme = parseTheme(v.theme_json);
  return {
    venue: {
      id: v.id, slug: v.slug, name: v.name, currency: v.currency, defaultLang: src, langs, priceNote: v.price_note,
      updatedAt: v.menu_updated_at, theme, info: parseInfo(v.info_json), features: parseFeatures(v.features_json), home: parseHome(v.home_json), words: parseWords(v.words_json),
    },
    sections,
    itemCount: sections.reduce((s, c) => s + c.count, 0),
  };
}
