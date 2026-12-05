/**
 * The guest front page: a hero (photo, headline, tagline) and big tiles that lead into the menu, a section,
 * a page of the owner's own (live sports, promotions) or a link. Stored in venues.home_json; owner-owned,
 * imports never touch it. Off until the owner turns it on, so the menu opens as before.
 */
import { ALL_LANGS, type GuestLang } from './langs';

export type HomeLook = 'light' | 'dark';
/** Text the owner typed per language; a missing language falls back to English, then the venue's main language. */
export type HomeText = Partial<Record<GuestLang, string>>;
export type TileTo =
  | { kind: 'menu' }
  | { kind: 'cat'; id: string }
  | { kind: 'page'; body: HomeText }
  | { kind: 'url'; href: string };
export interface HomeTile { id: string; title: HomeText; photo: string | null; to: TileTo }
export const PATTERNS = ['none', 'dots', 'rings', 'stripes', 'waves', 'grid', 'lozenge', 'own'] as const;
export type PatternKind = (typeof PATTERNS)[number];
export type HeadFont = 'auto' | 'display' | 'serif' | 'sans';
export type TextFont = 'sans' | 'serif';
export type ListLayout = 'list' | 'rounds';
export interface HomeConfig {
  on: boolean;
  look: HomeLook;
  /** the owner's colours: accent (buttons, pin, rule) and lines (tile edges, arrows); null = the look's own */
  accent: string | null;
  lines: string | null;
  /** headings (headline, tile titles, page titles): auto = the look's own (serif light, condensed dark) */
  headFont: HeadFont;
  textFont: TextFont;
  /** a decoration in a corner of the hero and at the top of the menu pages; 'own' tiles the owner's picture (patternPhoto) */
  pattern: PatternKind;
  patternPhoto: string | null;
  /** how a section's dishes are laid out: 'list' = every dish in rows (as before); 'rounds' = each group as a round
   *  photo beside its first three dishes with a "N more" button, the photo swapping sides from group to group */
  layout: ListLayout;
  /** the restaurant's own logo, faint and large, behind the menu pages */
  watermark: boolean;
  hero: string | null;
  kicker: HomeText;
  headline: HomeText;
  tagline: HomeText;
  tiles: HomeTile[];
  location: { on: boolean; title: HomeText; sub: HomeText; photo: string | null };
}

export const MAX_TILES = 8;
const PHOTO = /^[a-f0-9]{16,64}$/;
const ID = /^[\w-]{1,64}$/;

export function cleanText(t: unknown, max = 120): HomeText {
  const out: HomeText = {};
  if (!t || typeof t !== 'object') return out;
  for (const l of ALL_LANGS) {
    const v = (t as Record<string, unknown>)[l];
    if (typeof v === 'string') { const s = v.replace(/\r\n?/g, '\n').trim().slice(0, max); if (s) out[l] = s; }
  }
  return out;
}

/** An https (or http) address, a phone or a mail link; anything else is dropped. */
export function cleanHref(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 500) return '';
  if (/^(tel:\+?[\d\s()-]{3,30}|mailto:[^\s<>"]{3,200})$/i.test(s)) return s;
  try { const u = new URL(/^[a-z]+:/i.test(s) ? s : `https://${s}`); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : ''; } catch { return ''; }
}

function cleanTo(t: unknown): TileTo {
  const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
  if (o.kind === 'cat' && typeof o.id === 'string' && ID.test(o.id)) return { kind: 'cat', id: o.id };
  if (o.kind === 'page') return { kind: 'page', body: cleanText(o.body, 2000) };
  if (o.kind === 'url') { const href = cleanHref(o.href); if (href) return { kind: 'url', href }; }
  return { kind: 'menu' };
}

export function parseHome(json: string | null | undefined): HomeConfig {
  let h: Record<string, unknown> = {};
  try { h = json ? JSON.parse(json) : {}; } catch { /* defaults */ }
  if (!h || typeof h !== 'object') h = {};
  const photo = (p: unknown) => (typeof p === 'string' && PHOTO.test(p) ? p : null);
  const tiles = Array.isArray(h.tiles) ? h.tiles : [];
  const loc = (h.location && typeof h.location === 'object' ? h.location : {}) as Record<string, unknown>;
  const hex = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);
  return {
    on: h.on === true,
    look: h.look === 'dark' ? 'dark' : 'light',
    accent: hex(h.accent),
    lines: hex(h.lines),
    headFont: h.headFont === 'display' || h.headFont === 'serif' || h.headFont === 'sans' ? h.headFont : 'auto',
    textFont: h.textFont === 'serif' ? 'serif' : 'sans',
    // older settings were on/off for the lozenges
    pattern: h.pattern === true ? 'lozenge' : h.pattern === false ? 'none' : (PATTERNS as readonly unknown[]).includes(h.pattern) && !(h.pattern === 'own' && !photo(h.patternPhoto)) ? h.pattern as PatternKind : (h.pattern === undefined ? 'dots' : 'none'),
    patternPhoto: photo(h.patternPhoto),
    layout: h.layout === 'rounds' ? 'rounds' : 'list',
    watermark: h.watermark === true,
    hero: photo(h.hero),
    kicker: cleanText(h.kicker, 60),
    headline: cleanText(h.headline, 80),
    tagline: cleanText(h.tagline, 120),
    tiles: tiles.slice(0, MAX_TILES).flatMap((t: Record<string, unknown>, n: number) => {
      if (!t || typeof t !== 'object') return [];
      return [{ id: typeof t.id === 'string' && ID.test(t.id) ? t.id : `t${n + 1}`, title: cleanText(t.title, 40), photo: photo(t.photo), to: cleanTo(t.to) }];
    }),
    location: { on: loc.on !== false, title: cleanText(loc.title, 40), sub: cleanText(loc.sub, 120), photo: photo(loc.photo) },
  };
}

/** The text in this language: the language itself, else English, else the venue's main language, else any. */
export function pick(t: HomeText, lang: GuestLang, main: GuestLang): string {
  return t[lang] ?? t.en ?? t[main] ?? Object.values(t).find(Boolean) ?? '';
}

/** One string when every guest language reads the same, else one per language (the guest script's format). */
export function perLang(t: HomeText, langs: readonly GuestLang[], main: GuestLang): string | string[] {
  const a = langs.map((l) => pick(t, l, main));
  return a.every((x) => x === a[0]) ? a[0]! : a;
}

/** A first front page for a venue that has none: one tile per section, then the address. */
export function starterHome(sections: { id: string; name: HomeText }[]): HomeConfig {
  return {
    on: false, look: 'light', accent: null, lines: null, headFont: 'auto', textFont: 'sans', pattern: 'dots', patternPhoto: null, layout: 'list', watermark: false, hero: null, kicker: {}, headline: {}, tagline: {},
    tiles: sections.slice(0, 4).map((s, n) => ({ id: `t${n + 1}`, title: { ...s.name }, photo: null, to: { kind: 'cat', id: s.id } as TileTo })),
    location: { on: true, title: { ka: 'მისამართი', en: 'Location', ru: 'Как нас найти' }, sub: {}, photo: null },
  };
}

/** The page background of each look, for the phone's status bar and home screen icon. */
export const HOME_BG: Record<HomeLook, string> = { light: '#f7f1e6', dark: '#0b0906' };
/** Each look's own accent and line colours (guest-home.css), used until the owner picks theirs. */
export const LOOK_ACCENT: Record<HomeLook, string> = { light: '#c8102e', dark: '#dcae52' };
export const LOOK_LINES: Record<HomeLook, string> = { light: '#b8915a', dark: '#dcae52' };
/** The accent guests see: the owner's own, else the look's. */
export const lookAccent = (h: HomeConfig): string => h.accent ?? LOOK_ACCENT[h.look];

/** CSS variables for the owner's colours on the front page (empty when the look's own are kept). */
export function homeColorVars(h: HomeConfig): string {
  let s = '';
  if (h.accent) s += `;--lp-acc:${h.accent}`;
  if (h.lines) s += `;--lp-gold:${h.lines};--lp-edge:color-mix(in srgb,${h.lines} 55%,transparent)`;
  return s;
}
