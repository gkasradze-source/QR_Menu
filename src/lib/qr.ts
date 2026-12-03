import qrcode from 'qrcode-generator';

/** A crisp, scalable QR code as an inline SVG string. */
export function qrSvg(text: string, label: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace('<svg ', `<svg role="img" aria-label="${esc(label)}" `);
}

export type QrLayout = 'card' | 'tent' | 'sticker';
export interface QrDesign {
  color: 'accent' | 'black' | 'custom';
  /** the code colour when color is 'custom' */
  customColor: string;
  /** the colour of the venue name on print cards when there is no logo image; '' = same as the code */
  nameColor: string;
  dots: 'square' | 'round';
  logo: boolean;
  layout: QrLayout;
  cta: { ka: string; en: string; ru: string };
}
/** Colours offered for the written name on the print cards (all readable on white). */
export const NAME_COLORS: { hex: string; name: string }[] = [
  { hex: '#111111', name: 'Black' }, { hex: '#7a1f2b', name: 'Wine red' }, { hex: '#b3261e', name: 'Red' },
  { hex: '#0b3d91', name: 'Navy' }, { hex: '#1f5f4a', name: 'Forest green' }, { hex: '#8a6a1f', name: 'Gold' },
  { hex: '#5b3a29', name: 'Brown' }, { hex: '#4b2e83', name: 'Purple' },
];
const HEX = /^#[0-9a-f]{6}$/i;
export const DEFAULT_CTA = { ka: 'დაასკანერეთ მენიუსთვის', en: 'Scan for the menu', ru: 'Сканируйте, чтобы открыть меню' };

export function parseQrDesign(json: string | null | undefined): QrDesign {
  let d: Partial<QrDesign> = {};
  try { d = JSON.parse(json || '{}') as Partial<QrDesign>; } catch { /* default */ }
  const s = (v: unknown, max = 60) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  return {
    color: d.color === 'black' || d.color === 'custom' ? d.color : 'accent',
    customColor: HEX.test(d.customColor ?? '') ? d.customColor!.toLowerCase() : '#111111',
    nameColor: HEX.test(d.nameColor ?? '') ? d.nameColor!.toLowerCase() : '',
    dots: d.dots === 'round' ? 'round' : 'square',
    logo: d.logo !== false,
    layout: d.layout === 'tent' || d.layout === 'sticker' ? d.layout : 'card',
    cta: { ka: s(d.cta?.ka) || DEFAULT_CTA.ka, en: s(d.cta?.en) || DEFAULT_CTA.en, ru: s(d.cta?.ru) || DEFAULT_CTA.ru },
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * A designed QR code: colour, round or square dots, rounded finder eyes and, with `logo`, a clear square in the
 * middle for the venue's logo. Error correction H keeps it readable with the middle covered (up to ~30% loss;
 * the hole is ~6% of the area). Returns a standalone SVG; `logoHref` is drawn in the hole when given.
 */
export function qrSvgStyled(text: string, opts: { color: string; dots: 'square' | 'round'; logoHref?: string | null; label: string; size?: number }): string {
  const q = qrcode(0, opts.logoHref ? 'H' : opts.dots === 'round' ? 'Q' : 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const m = 2; // quiet zone, in modules
  const total = n + m * 2;
  const hole = opts.logoHref ? Math.max(5, Math.round(n * 0.24) | 1) : 0; // odd, so it centres
  const h0 = Math.floor((n - hole) / 2), h1 = h0 + hole;
  const inEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const inHole = (r: number, c: number) => hole > 0 && r >= h0 && r < h1 && c >= h0 && c < h1;
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!q.isDark(r, c) || inEye(r, c) || inHole(r, c)) continue;
      const x = c + m, y = r + m;
      parts.push(opts.dots === 'round' ? `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.48"/>` : `<rect x="${x}" y="${y}" width="1.02" height="1.02"/>`);
    }
  }
  const eye = (r: number, c: number) => {
    const x = c + m, y = r + m;
    const rr = opts.dots === 'round' ? 1.6 : 0.3;
    return `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${rr}" fill="none" stroke="${esc(opts.color)}" stroke-width="1"/>`
      + `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${opts.dots === 'round' ? 0.9 : 0.15}"/>`;
  };
  const eyes = eye(0, 0) + eye(0, n - 7) + eye(n - 7, 0);
  const logo = opts.logoHref
    ? `<image href="${esc(opts.logoHref)}" x="${h0 + m + 0.6}" y="${h0 + m + 0.6}" width="${hole - 1.2}" height="${hole - 1.2}" preserveAspectRatio="xMidYMid meet"/>`
    : '';
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}"${size} role="img" aria-label="${esc(opts.label)}" shape-rendering="${opts.dots === 'round' ? 'auto' : 'crispEdges'}">`
    + `<rect width="${total}" height="${total}" fill="#fff"/>`
    + `<g fill="${esc(opts.color)}">${parts.join('')}${eyes}</g>${logo}</svg>`;
}

/** The colour the code is drawn in: the venue accent only when it is dark enough to scan reliably. */
export function qrInk(design: QrDesign, accent: string): string {
  if (design.color === 'black') return '#111111';
  return scannable(design.color === 'custom' ? design.customColor : accent);
}

/** The colour, when it has a contrast of at least 4.5:1 with white (so phones read it), else near-black. */
export function scannable(color: string): string {
  const hex = HEX.test(color) ? color : '#111111';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return (1.05 / (lum + 0.05)) >= 4.5 ? hex : '#111111';
}
