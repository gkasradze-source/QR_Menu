import { sourceHash } from '../hash';
import { listSizes, sizeKey, sizeTexts } from './venue-sizes';
import type { Db } from './types';
import { parseFeatures, type Allergen, type Features } from '../features';
import { parseHome, type HomeConfig } from '../home';
import { cleanInfoTr, parseWords, type InfoTr, type Words } from '../words';

import { LANGS, isExtra, parseExtraLangs, venueLangs, type ExtraLang, type GuestLang, type Lang } from '../langs';
export { LANGS, type Lang };
export { BUILTIN_TAGS as TAGS } from '../words';
/** a built-in tag (vegan, spicy, ...) or one of the venue's own (c + id); see src/lib/words.ts */
export type Tag = string;

export type ThemeStyle = 'typeset' | 'night' | 'compass' | 'plate' | 'grid';
/** logoW/logoH: pixel size of the stored logo (for layout without jumps). logoHasName: the logo already shows the name, so guests see the logo in place of the text name. logoPlate: a white backing so a dark logo shows on dark versions. */
export interface VenueTheme { style: ThemeStyle; accent: string; photos: boolean; logoKey?: string; logoW?: number; logoH?: number; logoHasName?: boolean; logoPlate?: boolean;
  /** the dish at the top of the Black plate menu: a dish id, 'none', or unset for the automatic pick */
  featured?: string;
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
  const style: ThemeStyle = t.style === 'night' || t.style === 'compass' || t.style === 'plate' || t.style === 'grid' ? t.style : 'typeset';
  const dim = (n: unknown) => (typeof n === 'number' && n >= 1 && n <= 4096 ? Math.round(n) : undefined);
  const logo = t.logoKey && /^l\/[a-f0-9]{16,64}\.webp$/.test(t.logoKey)
    ? { logoKey: t.logoKey, logoW: dim(t.logoW) ?? 192, logoH: dim(t.logoH) ?? 192, logoHasName: t.logoHasName === true, logoPlate: t.logoPlate === true }
    : {};
  return { style, accent: /^#[0-9a-f]{6}$/i.test(t.accent ?? '') ? t.accent! : '#0b3d91', photos: t.photos !== false, ...logo,
    ...(typeof t.featured === 'string' && /^[\w-]{1,64}$/.test(t.featured) ? { featured: t.featured } : {}),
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
  const [cats, catTr, items, itemTr, prices, tags, allergens] = await Promise.all([
    db.prepare('SELECT id, parent_id, position, photo_key FROM categories WHERE venue_id = ? AND is_visible = 1 ORDER BY position').bind(v.id).all<{ id: string; parent_id: string | null; position: number; photo_key: string | null }>(),
    db.prepare('SELECT category_id AS id, lang, name, name_override, description, source_hash, reviewed FROM category_translations WHERE venue_id = ?').bind(v.id).all<TrRow>(),
    db.prepare(`SELECT id, category_id, is_available, available_override, photo_key, position, kcal, allergens_checked FROM items
                 WHERE venue_id = ? AND is_visible = 1 AND is_archived = 0 ORDER BY position`).bind(v.id)
      .all<{ id: string; category_id: string; is_available: number; available_override: number | null; photo_key: string | null; position: number; kcal: number | null; allergens_checked: number }>(),
    db.prepare('SELECT item_id AS id, lang, name, name_override, description, source_hash, reviewed FROM item_translations WHERE venue_id = ?').bind(v.id).all<TrRow>(),
    // a size the owner took off the menu isn't sent; a dish with every size off isn't shown
    db.prepare('SELECT item_id, COALESCE(label_override, label) AS label, price_minor, override_minor FROM item_prices WHERE venue_id = ? AND is_visible = 1 ORDER BY position').bind(v.id)
      .all<{ item_id: string; label: string; price_minor: number; override_minor: number | null }>(),
    db.prepare('SELECT item_id, tag FROM item_tags WHERE venue_id = ?').bind(v.id).all<{ item_id: string; tag: Tag }>(),
    db.prepare('SELECT item_id, allergen FROM item_allergens WHERE venue_id = ?').bind(v.id).all<{ item_id: string; allergen: Allergen }>(),
  ]);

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
  const group = <T extends { id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) m.set(r.id, [...(m.get(r.id) ?? []), r]);
    return m;
  };
  const catTexts = group(catTr.results);
  const itemTexts = group(itemTr.results);
  const own = new Map((await listSizes(db, v.id)).map((z) => [sizeKey(z.label), z]));
  const pricesBy = new Map<string, PublicPrice[]>();
  for (const p of prices.results) {
    const label = p.label;
    pricesBy.set(p.item_id, [...(pricesBy.get(p.item_id) ?? []), { label: sizeTexts(label, own), minor: p.override_minor ?? p.price_minor }]);
  }
  const tagsBy = new Map<string, Tag[]>();
  for (const t of tags.results) tagsBy.set(t.item_id, [...(tagsBy.get(t.item_id) ?? []), t.tag]);
  const allergensBy = new Map<string, Allergen[]>();
  for (const a of allergens.results) allergensBy.set(a.item_id, [...(allergensBy.get(a.item_id) ?? []), a.allergen]);

  const itemsByCat = new Map<string, PublicItem[]>();
  for (const i of items.results) {
    const ps = pricesBy.get(i.id) ?? [];
    if (!ps.length) continue; // an item with no price is not shown to guests
    const t = await texts(itemTexts.get(i.id));
    const avail = i.available_override ?? i.is_available;
    itemsByCat.set(i.category_id, [...(itemsByCat.get(i.category_id) ?? []), {
      id: i.id, name: t.name, description: t.description, prices: ps, tags: tagsBy.get(i.id) ?? [],
      photo: i.photo_key, soldOut: !avail,
      allergens: i.allergens_checked ? allergensBy.get(i.id) ?? [] : null, kcal: i.kcal ?? null,
    }]);
  }

  const nodes = new Map<string, PublicCategory & { parent: string | null; position: number }>();
  for (const c of cats.results) {
    const t = await texts(catTexts.get(c.id));
    nodes.set(c.id, { id: c.id, name: t.name, photo: c.photo_key, items: itemsByCat.get(c.id) ?? [], children: [], count: 0, parent: c.parent_id, position: c.position });
  }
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
