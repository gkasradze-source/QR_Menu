/** The languages the menu is written in; the venue's main language is one of them. */
export const LANGS = ['ka', 'en', 'ru'] as const;
export type Lang = (typeof LANGS)[number];

/** Guest languages beyond the three the menu is written in. Their dish texts come from machine translation. */
export const EXTRA_LANGS = ['tr', 'he', 'ar', 'uk', 'de', 'fr', 'hy', 'az', 'zh'] as const;
export type ExtraLang = (typeof EXTRA_LANGS)[number];
export type GuestLang = Lang | ExtraLang;
export const ALL_LANGS: readonly GuestLang[] = [...LANGS, ...EXTRA_LANGS];
export const RTL: readonly GuestLang[] = ['he', 'ar'];

/** Name in the language itself (for guests), in English (for the admin), and a short code for the switch. */
export const LANG_INFO: Record<GuestLang, { native: string; english: string; short: string }> = {
  ka: { native: 'ქართული', english: 'Georgian', short: 'ქა' },
  en: { native: 'English', english: 'English', short: 'EN' },
  ru: { native: 'Русский', english: 'Russian', short: 'RU' },
  tr: { native: 'Türkçe', english: 'Turkish', short: 'TR' },
  he: { native: 'עברית', english: 'Hebrew', short: 'HE' },
  ar: { native: 'العربية', english: 'Arabic', short: 'AR' },
  uk: { native: 'Українська', english: 'Ukrainian', short: 'UA' },
  de: { native: 'Deutsch', english: 'German', short: 'DE' },
  fr: { native: 'Français', english: 'French', short: 'FR' },
  hy: { native: 'Հայերեն', english: 'Armenian', short: 'HY' },
  az: { native: 'Azərbaycanca', english: 'Azerbaijani', short: 'AZ' },
  zh: { native: '中文', english: 'Chinese', short: '中文' },
};

export const isExtra = (l: string): l is ExtraLang => (EXTRA_LANGS as readonly string[]).includes(l);

/** The extra languages a venue turned on, from venues.extra_langs. */
export function parseExtraLangs(json: string | null | undefined): ExtraLang[] {
  try {
    const a = JSON.parse(json ?? '[]') as unknown;
    return Array.isArray(a) ? EXTRA_LANGS.filter((l) => a.includes(l)) : [];
  } catch { return []; }
}

/** Every language a venue's guests can pick, in menu order. */
export const venueLangs = (extra: readonly ExtraLang[]): GuestLang[] => [...LANGS, ...extra];
