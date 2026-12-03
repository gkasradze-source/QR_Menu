import type { ThemeStyle } from './db/menu';
import { onColor, readableOn } from './color';

export interface ThemeDef {
  id: ThemeStyle;
  name: string;
  idea: string;
  bg: string;
  defaultAccent: string;
  themeColor: string;
  fonts: string; // @font-face rules
  preload: string[];
}

const face = (family: string, file: string, range: string, weight = '300 800') =>
  `@font-face{font-family:"${family}";src:url(/fonts/${file}) format("woff2");font-weight:${weight};font-display:swap;unicode-range:${range}}`;
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const CYR = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const GEO = 'U+0589,U+10A0-10FF,U+1C90-1CBA,U+1CBD-1CBF,U+205A,U+2D00-2D2F,U+2E31';
const LARI = 'U+20BE';
const georgian = face('Noto Sans Georgian', 'noto-sans-georgian.woff2', GEO, '100 900');

export const THEMES: Record<ThemeStyle, ThemeDef> = {
  typeset: {
    id: 'typeset', name: 'Typeset index', idea: 'Type is the interface: sections as a numbered index, no decoration.',
    bg: '#ffffff', defaultAccent: '#0b3d91', themeColor: '#ffffff',
    fonts: [face('Inter Tight', 'inter-tight-latin.woff2', LATIN, '100 900'), face('Inter Tight', 'inter-tight-cyrillic.woff2', CYR, '100 900'), face('Inter Tight', 'inter-tight-lari.woff2', LARI, '100 900'), georgian].join(''),
    preload: ['/fonts/inter-tight-latin.woff2'],
  },
  night: {
    id: 'night', name: 'Night table', idea: 'A dark, photo-led room for evening service.',
    bg: '#13120f', defaultAccent: '#e9a23b', themeColor: '#13120f',
    fonts: [face('Manrope', 'manrope-latin.woff2', LATIN, '200 800'), face('Manrope', 'manrope-cyrillic.woff2', CYR, '200 800'), face('Manrope', 'noto-sans-lari.woff2', LARI, '100 900'), georgian].join(''),
    preload: ['/fonts/manrope-latin.woff2'],
  },
  compass: {
    id: 'compass', name: 'Sticky compass', idea: 'Never lost: a sticky bar always says where you are.',
    bg: '#ffffff', defaultAccent: '#1f6f4a', themeColor: '#ffffff',
    fonts: [face('Noto Sans', 'noto-sans-latin.woff2', LATIN, '100 900'), face('Noto Sans', 'noto-sans-cyrillic.woff2', CYR, '100 900'), face('Noto Sans', 'noto-sans-lari.woff2', LARI, '100 900'), georgian].join(''),
    preload: ['/fonts/noto-sans-latin.woff2'],
  },
  plate: {
    id: 'plate', name: 'Black plate', idea: 'Dish photos float on true black; serif names, a big photo row for every dish that has one.',
    bg: '#000000', defaultAccent: '#e2b04a', themeColor: '#000000',
    fonts: [
      face('Noto Serif', 'noto-serif-latin.woff2', LATIN, '100 900'), face('Noto Serif', 'noto-serif-cyrillic.woff2', CYR, '100 900'),
      face('Noto Serif', 'noto-sans-lari.woff2', LARI, '100 900'), face('Noto Serif Georgian', 'noto-serif-georgian.woff2', GEO, '100 900'),
      face('Noto Sans', 'noto-sans-latin.woff2', LATIN, '100 900'), face('Noto Sans', 'noto-sans-cyrillic.woff2', CYR, '100 900'),
      face('Noto Sans', 'noto-sans-lari.woff2', LARI, '100 900'), georgian,
    ].join(''),
    preload: ['/fonts/noto-serif-latin.woff2'],
  },
  grid: {
    id: 'grid', name: 'Plate grid', idea: 'Every dish is a square tile, two to a row: its photo, or the accent colour when it has none.',
    bg: '#e8ebe5', defaultAccent: '#2f5d3a', themeColor: '#e8ebe5',
    fonts: [face('Golos Text', 'golos-text-latin.woff2', LATIN, '400 900'), face('Golos Text', 'golos-text-cyrillic.woff2', CYR, '400 900'), face('Golos Text', 'noto-sans-lari.woff2', LARI, '100 900'), georgian].join(''),
    preload: ['/fonts/golos-text-latin.woff2'],
  },
};

/** Accent tokens adjusted for contrast on this theme's background. */
export function accentVars(style: ThemeStyle, accent: string): string {
  const def = THEMES[style];
  const text = readableOn(accent, def.bg, 4.5);
  return `--accent:${accent};--accent-text:${text};--on-accent:${onColor(accent)}`;
}

/** The front page's own type (src/styles/guest-home.css): a condensed display face, a serif headline and a sans for tiles. */
export const HOME_FONTS = [
  face('LP Display', 'oswald-latin.woff2', LATIN, '200 700'), face('LP Display', 'oswald-cyrillic.woff2', CYR, '200 700'),
  face('LP Serif', 'noto-serif-latin.woff2', LATIN, '100 900'), face('LP Serif', 'noto-serif-cyrillic.woff2', CYR, '100 900'), face('LP Serif', 'noto-serif-georgian.woff2', GEO, '100 900'),
  face('LP Sans', 'noto-sans-latin.woff2', LATIN, '100 900'), face('LP Sans', 'noto-sans-cyrillic.woff2', CYR, '100 900'), face('LP Sans', 'noto-sans-georgian.woff2', GEO, '100 900'),
  face('LP Sans', 'noto-sans-lari.woff2', LARI, '100 900'),
].join('');
