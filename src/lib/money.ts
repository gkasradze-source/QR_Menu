/**
 * Money is always integer tetri (minor units). 1 GEL = 100 tetri.
 * parsePrice accepts what Georgian POS exports and owners type:
 *   12   12.50   12,50   12 ₾   GEL 12   12.5 GEL   1 200,50   1,200.50   ₾12
 */
export const MAX_PRICE_MINOR = 100_000 * 100; // ₾100,000

export type PriceParse =
  | { ok: true; minor: number }
  | { ok: false; reason: 'empty' | 'not_a_number' | 'negative' };

export function parsePrice(raw: unknown): PriceParse {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { ok: false, reason: 'not_a_number' };
    if (raw < 0) return { ok: false, reason: 'negative' };
    return { ok: true, minor: Math.round(raw * 100) };
  }
  let s = String(raw ?? '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  // currency markers anywhere: ₾, GEL, Lari, ლარი, ლ.
  s = s.replace(/₾|\bGEL\b|\blari\b|ლარი|ლ\./gi, '').replace(/[  \s]+/g, ' ').trim();
  let negative = false;
  if (/^-/.test(s) || /^\(.*\)$/.test(s)) { negative = true; s = s.replace(/^-|^\(|\)$/g, '').trim(); }
  s = s.replace(/ /g, '');
  if (!/^[0-9.,']+$/.test(s) || !/[0-9]/.test(s)) return { ok: false, reason: 'not_a_number' };
  s = s.replace(/'/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let intPart: string;
  let fracPart = '';
  if (lastDot >= 0 && lastComma >= 0) {
    // the later separator is the decimal one; the other is grouping
    const dec = Math.max(lastDot, lastComma);
    intPart = s.slice(0, dec).replace(/[.,]/g, '');
    fracPart = s.slice(dec + 1);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const parts = s.split(sep);
    const tail = parts[parts.length - 1] ?? '';
    if (parts.length === 2 && tail.length !== 3) {
      intPart = parts[0] ?? '';
      fracPart = tail;
    } else if (parts.length === 2 && tail.length === 3 && sep === ',') {
      // "1,200" is grouping in en exports; "12,500" too. A decimal comma has 1-2 digits.
      intPart = parts.join('');
    } else if (parts.length === 2 && tail.length === 3 && sep === '.') {
      // "1.200" is ambiguous; POS exports in Georgia use "." as a decimal point with 2 digits,
      // so three digits after a dot means grouping.
      intPart = parts.join('');
    } else {
      intPart = parts.join(''); // 1.200.000 or 1,200,000
    }
  } else {
    intPart = s;
  }
  if (fracPart.length > 2) return { ok: false, reason: 'not_a_number' };
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart)) return { ok: false, reason: 'not_a_number' };
  const minor = Number(intPart || '0') * 100 + Number((fracPart + '00').slice(0, 2));
  if (negative && minor > 0) return { ok: false, reason: 'negative' };
  return { ok: true, minor };
}

/** 2600 -> "26", 350 -> "3.50", 190 -> "1.90". Never shows ".00". */
export function formatMinor(minor: number): string {
  const whole = Math.trunc(minor / 100);
  const frac = Math.abs(minor % 100);
  const w = whole.toLocaleString('en-US').replace(/,/g, ' ');
  return frac === 0 ? w : `${w}.${String(frac).padStart(2, '0')}`;
}

export function formatPrice(minor: number, currency = 'GEL'): string {
  return currency === 'GEL' ? `${formatMinor(minor)} ₾` : `${formatMinor(minor)} ${currency}`;
}
