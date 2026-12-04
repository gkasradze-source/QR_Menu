/** Guest page type: the look's own faces (src/styles/guest-home.css), loaded per script by unicode-range. */
const face = (family: string, file: string, range: string, weight = '300 800') =>
  `@font-face{font-family:"${family}";src:url(/fonts/${file}) format("woff2");font-weight:${weight};font-display:swap;unicode-range:${range}}`;
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const CYR = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const GEO = 'U+0589,U+10A0-10FF,U+1C90-1CBA,U+1CBD-1CBF,U+205A,U+2D00-2D2F,U+2E31';
const LARI = 'U+20BE';

/** The dish lists' layout under the look: a numbered index on light, photo tiles on dark. */
export type ListStyle = 'typeset' | 'night';

/** A condensed display face, a serif and a sans; "Noto Sans Georgian" is the body's fallback for Georgian. */
export const HOME_FONTS = [
  face('LP Display', 'oswald-latin.woff2', LATIN, '200 700'), face('LP Display', 'oswald-cyrillic.woff2', CYR, '200 700'),
  face('LP Serif', 'noto-serif-latin.woff2', LATIN, '100 900'), face('LP Serif', 'noto-serif-cyrillic.woff2', CYR, '100 900'), face('LP Serif', 'noto-serif-georgian.woff2', GEO, '100 900'),
  face('LP Sans', 'noto-sans-latin.woff2', LATIN, '100 900'), face('LP Sans', 'noto-sans-cyrillic.woff2', CYR, '100 900'), face('LP Sans', 'noto-sans-georgian.woff2', GEO, '100 900'),
  face('LP Sans', 'noto-sans-lari.woff2', LARI, '100 900'),
  face('Noto Sans Georgian', 'noto-sans-georgian.woff2', GEO, '100 900'),
].join('');
