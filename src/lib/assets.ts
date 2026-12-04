/**
 * The guest page's styles and script, and the admin's Georgian and Russian word lists, served as versioned files
 * (/assets/<name>-<hash>.css|js) that browsers keep for a year, instead of inside every page. The hash changes whenever the content does, so a deploy never serves
 * a stale copy. The build minifies the ?raw imports (astro.config.mjs).
 */
import baseCss from '../styles/guest-base.css?raw';
import brandCss from '../styles/guest-brand.css?raw';
import homeCss from '../styles/guest-home.css?raw';
import roundsCss from '../styles/guest-rounds.css?raw';
import typesetCss from '../styles/theme-typeset.css?raw';
import nightCss from '../styles/theme-night.css?raw';
import guestJs from '../scripts/guest.js?raw';
import adminI18nJs from '../scripts/admin-i18n.js?raw';
import adminImageJs from '../scripts/admin-image.js?raw';
import adminCss from '../styles/admin.css?raw';
import { KA } from './admin-ka';
import { RU } from './admin-ru';
import { HOME_FONTS } from './themes';
import type { ListStyle } from './themes';

/** FNV-1a, 32 bit: enough to tell two builds apart, and synchronous (computed once per Worker start). */
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

// the cascade order is the one the inline page had: base, brand, front page, round photos, then the list style
const shared = HOME_FONTS + baseCss + brandCss + homeCss + roundsCss;
const FILES: Record<string, { body: string; type: string }> = {
  light: { body: shared + typesetCss, type: 'text/css; charset=utf-8' },
  dark: { body: shared + nightCss, type: 'text/css; charset=utf-8' },
  menu: { body: guestJs, type: 'text/javascript; charset=utf-8' },
  admin: { body: adminCss, type: 'text/css; charset=utf-8' },
  // photo resizing, framing and upload, shared by the admin's photo pages
  'admin-image': { body: adminImageJs, type: 'text/javascript; charset=utf-8' },
  // the admin's dictionary and the translator for what its page scripts write (src/lib/admin-i18n.ts)
  'admin-ka': { body: `window.__qmRU=${JSON.stringify(KA)};${adminI18nJs}`, type: 'text/javascript; charset=utf-8' },
  'admin-ru': { body: `window.__qmRU=${JSON.stringify(RU)};${adminI18nJs}`, type: 'text/javascript; charset=utf-8' },
};
const HASH: Record<string, string> = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fnv(f.body)]));

export function guestCssHref(style: ListStyle): string {
  const k = style === 'night' ? 'dark' : 'light';
  return `/assets/${k}-${HASH[k]}.css`;
}
export const guestJsHref = (): string => `/assets/menu-${HASH.menu}.js`;
export const adminCssHref = (): string => `/assets/admin-${HASH.admin}.css`;
export const adminImageHref = (): string => `/assets/admin-image-${HASH['admin-image']}.js`;
export const adminI18nHref = (lang: 'ka' | 'ru'): string => `/assets/admin-${lang}-${HASH[`admin-${lang}`]}.js`;

/** The file for /assets/<name>-<hash>.<ext>. A hash from an older build (a page cached before a deploy) still gets
 *  today's file, cached briefly, so that page keeps its styles. */
export function guestAsset(file: string): { body: string; type: string; current: boolean } | null {
  const m = /^(light|dark|menu|admin|admin-image|admin-ka|admin-ru)-([a-z0-9]+)\.(css|js)$/.exec(file);
  if (!m) return null;
  const f = FILES[m[1]!]!;
  if ((m[3] === 'css') !== f.type.startsWith('text/css')) return null;
  return { ...f, current: HASH[m[1]!] === m[2] };
}
