/**
 * The owner's own guest wording, dish tags and per-language info texts. Stored in venues.words_json
 * (info texts in venues.info_json.tr). Anything the owner leaves empty uses the built-in wording, so an
 * empty object means the menu reads exactly as before.
 */
import { ALL_LANGS, type GuestLang } from './langs';
import { UI, uiText, tagText } from './i18n';
import { FX_TEXT } from './features';
import { cleanText, type HomeText } from './home';

export type { HomeText };

/** The six tags every venue starts with. */
export const BUILTIN_TAGS = ['vegan', 'vegetarian', 'spicy', 'nuts', 'new', 'signature'] as const;
export const CUSTOM_TAG = /^c[a-z0-9]{6,16}$/;
export const MAX_CUSTOM_TAGS = 24;

type UiKey = keyof typeof UI;
type FxKey = keyof typeof FX_TEXT;

/**
 * The guest words an owner can reword, by screen. Left out on purpose: the allergen names and the allergen
 * safety notes (legal wording), plural forms ("result|results") and screen-reader-only words.
 */
export const WORD_GROUPS: { title: string; keys: { k: `u:${UiKey}` | `f:${FxKey}`; what: string }[] }[] = [
  { title: 'Menu screens', keys: [
    { k: 'u:menu', what: 'Menu button (front page)' },
    { k: 'u:fullMenu', what: 'Link to the whole menu (front page)' },
    { k: 'u:search', what: 'Search label' },
    { k: 'u:searchCount', what: 'Search box hint ({n} is the number of dishes)' },
    { k: 'u:noResults', what: 'Search found nothing' },
    { k: 'u:browseAll', what: 'Button under an empty search' },
    { k: 'u:back', what: 'Back button' },
    { k: 'u:nowShowing', what: 'Over the section name while scrolling' },
    { k: 'u:soon', what: 'An empty section' },
    { k: 'u:soldOut', what: 'Sold out' },
    { k: 'u:updated', what: 'Footer: menu updated' },
    { k: 'u:offline', what: 'Shown without internet' },
  ] },
  { title: 'Dish card', keys: [
    { k: 'u:showWaiter', what: 'Show to the waiter' },
    { k: 'u:hideWaiter', what: 'Back from the waiter view' },
    { k: 'u:close', what: 'Close' },
    { k: 'f:kcal', what: 'Calories unit' },
  ] },
  { title: 'Info sheet', keys: [
    { k: 'u:info', what: 'Info button' },
    { k: 'u:hours', what: 'Opening hours heading' },
    { k: 'u:address', what: 'Address heading, also the front page address row' },
    { k: 'u:phone', what: 'Phone heading' },
    { k: 'u:wifi', what: 'Wi-Fi heading' },
    { k: 'u:password', what: 'Wi-Fi password' },
    { k: 'u:map', what: 'Map link' },
    { k: 'u:copy', what: 'Copy button' },
    { k: 'u:copied', what: 'After copying' },
  ] },
  { title: 'Reviews', keys: [
    { k: 'f:rateQ', what: 'Review card question' },
    { k: 'f:rateHint', what: 'Under the question' },
    { k: 'f:rateRow', what: 'Info sheet: rate your visit' },
    { k: 'f:lowTitle', what: '1 to 3 stars: title' },
    { k: 'f:lowSub', what: '1 to 3 stars: text' },
    { k: 'f:notePh', what: '1 to 3 stars: note box hint' },
    { k: 'f:contactPh', what: 'Contact box hint' },
    { k: 'f:sendManager', what: 'Send to the manager button' },
    { k: 'f:orGoogle', what: 'Offer to post publicly' },
    { k: 'f:google', what: 'Google review button' },
    { k: 'f:thanks', what: '4 or 5 stars: title' },
    { k: 'f:highSub', what: '4 or 5 stars: text' },
    { k: 'f:highNote', what: '4 or 5 stars: note box hint' },
    { k: 'f:send', what: 'Send button' },
    { k: 'f:notNow', what: 'Not now button' },
    { k: 'f:noteSent', what: 'After sending a note' },
  ] },
  { title: 'Allergen filter', keys: [
    { k: 'f:allergies', what: 'Allergy button' },
    { k: 'f:alSub', what: 'Filter: explanation' },
    { k: 'f:showMenu', what: 'Filter: show the menu button' },
    { k: 'f:clear', what: 'Filter: clear button' },
    { k: 'f:avoiding', what: 'Allergy button with a filter on ({n} is the number)' },
  ] },
  { title: 'Waiter calls', keys: [
    { k: 'f:table', what: 'Table' },
    { k: 'f:callWaiter', what: 'Call waiter button' },
    { k: 'f:bill', what: 'Bill button' },
    { k: 'f:payHow', what: 'How will you pay?' },
    { k: 'f:byCard', what: 'By card' },
    { k: 'f:byCash', what: 'In cash' },
    { k: 'f:waiterSent', what: 'After calling' },
    { k: 'f:billSent', what: 'After asking for the bill' },
    { k: 'f:seen', what: 'The staff saw the call' },
    { k: 'f:cancelCall', what: 'Cancel the call' },
    { k: 'f:callFail', what: 'The call could not be sent' },
  ] },
];
export const WORD_KEYS: readonly string[] = WORD_GROUPS.flatMap((g) => g.keys.map((x) => x.k));

/** The built-in text of a word key in a language. */
export function defaultWord(k: string, lang: GuestLang): string {
  const [kind, key] = k.split(':') as ['u' | 'f', string];
  if (kind === 'u') return key in UI ? uiText(key as UiKey, lang) : '';
  const t = (FX_TEXT as Record<string, Record<GuestLang, string>>)[key];
  return t ? t[lang] : '';
}

export interface CustomTag { id: string; name: HomeText }
export interface Words {
  /** owner wording by word key ('u:menu', 'f:callWaiter') */
  w: Record<string, HomeText>;
  /** owner names for tags, built-in or own */
  tags: Record<string, HomeText>;
  /** the venue's own tags, in the order they show in the dish editor */
  custom: CustomTag[];
}

const placeholdersOk = (k: string, s: string) => !defaultWord(k, 'en').includes('{n}') || s.includes('{n}');

export function parseWords(json: string | null | undefined): Words {
  let o: Record<string, unknown> = {};
  try { o = json ? JSON.parse(json) : {}; } catch { /* defaults */ }
  if (!o || typeof o !== 'object') o = {};
  const w: Record<string, HomeText> = {};
  const rawW = (o.w && typeof o.w === 'object' ? o.w : {}) as Record<string, unknown>;
  for (const k of WORD_KEYS) {
    const t = cleanText(rawW[k], 300);
    for (const l of Object.keys(t) as GuestLang[]) if (!placeholdersOk(k, t[l]!)) delete t[l];
    if (Object.keys(t).length) w[k] = t;
  }
  const custom: CustomTag[] = [];
  for (const c of Array.isArray(o.custom) ? o.custom.slice(0, MAX_CUSTOM_TAGS) : []) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !CUSTOM_TAG.test(c.id) || custom.some((x) => x.id === c.id)) continue;
    const name = cleanText(c.name, 40);
    if (Object.keys(name).length) custom.push({ id: c.id, name });
  }
  const tags: Record<string, HomeText> = {};
  const rawT = (o.tags && typeof o.tags === 'object' ? o.tags : {}) as Record<string, unknown>;
  for (const id of BUILTIN_TAGS) { const t = cleanText(rawT[id], 40); if (Object.keys(t).length) tags[id] = t; }
  return { w, tags, custom };
}

/** A guest word in a language: the owner's, else the built-in one. */
export function word(W: Words, k: string, lang: GuestLang): string {
  return W.w[k]?.[lang] ?? defaultWord(k, lang);
}

/** Every tag the venue can put on a dish: the six built-in ones, then its own. */
export function venueTags(W: Words): string[] {
  return [...BUILTIN_TAGS, ...W.custom.map((c) => c.id)];
}
export const isVenueTag = (W: Words, id: string) => (BUILTIN_TAGS as readonly string[]).includes(id) || W.custom.some((c) => c.id === id);

/** A tag's name in a language: the owner's, else the built-in name; an own tag falls back to English, then any language. */
export function tagName(W: Words, id: string, lang: GuestLang): string {
  const own = W.tags[id]?.[lang];
  if (own) return own;
  const c = W.custom.find((x) => x.id === id);
  if (c) return c.name[lang] ?? c.name.en ?? Object.values(c.name).find(Boolean) ?? '';
  return tagText(id, lang);
}

/** Info texts that can differ by language (the plain field is the main language). */
export const INFO_TEXTS = ['priceNote', 'hours', 'address'] as const;
export type InfoText = (typeof INFO_TEXTS)[number];
export type InfoTr = Partial<Record<InfoText, HomeText>>;
export function cleanInfoTr(raw: unknown): InfoTr {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: InfoTr = {};
  for (const k of INFO_TEXTS) { const t = cleanText(o[k], k === 'hours' ? 500 : 300); if (Object.keys(t).length) out[k] = t; }
  return out;
}
/** In the guest's language, else English (more guests read it than the main language), else the main text. */
export function infoText(tr: InfoTr | undefined, k: InfoText, main: string, lang: GuestLang): string {
  return tr?.[k]?.[lang] ?? tr?.[k]?.en ?? main;
}

export const isGuestLang = (l: string): l is GuestLang => (ALL_LANGS as readonly string[]).includes(l);
