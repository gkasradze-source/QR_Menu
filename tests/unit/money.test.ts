import { describe, expect, it } from 'vitest';
import { formatMinor, formatPrice, parsePrice } from '../../src/lib/money';

describe('parsePrice accepts every format the brief lists', () => {
  it.each([
    ['12', 1200], ['12.50', 1250], ['12,50', 1250], ['12 ₾', 1200], ['GEL 12', 1200],
    ['12₾', 1200], ['₾ 12.5', 1250], ['1.90', 190], ['1,7', 170], ['3.50₾', 350],
    ['1 200,50', 120050], ['1,200.50', 120050], ['1.200,50', 120050], ["1'200", 120000],
    ['12 GEL', 1200], ['12 ლარი', 1200], ['1.200', 120000], ['0', 0], ['  95  ', 9500], ['1,200', 120000],
  ])('%s -> %i tetri', (raw, minor) => {
    expect(parsePrice(raw)).toEqual({ ok: true, minor });
  });
  it('takes numbers from xlsx cells', () => {
    expect(parsePrice(12.5)).toEqual({ ok: true, minor: 1250 });
    expect(parsePrice(0.1 + 0.2)).toEqual({ ok: true, minor: 30 });
  });
  it.each(['abc', '12a', '1.234.5x', '12.3456', ''])('rejects %s', (raw) => {
    expect(parsePrice(raw).ok).toBe(false);
  });
  it('flags negatives separately', () => {
    expect(parsePrice('-5')).toEqual({ ok: false, reason: 'negative' });
    expect(parsePrice('(5)')).toEqual({ ok: false, reason: 'negative' });
    expect(parsePrice(-1)).toEqual({ ok: false, reason: 'negative' });
  });
});

describe('formatting', () => {
  it('drops .00 and keeps tetri', () => {
    expect(formatMinor(2600)).toBe('26');
    expect(formatMinor(350)).toBe('3.50');
    expect(formatMinor(190)).toBe('1.90');
    expect(formatPrice(9500)).toBe('95 ₾');
    expect(formatMinor(1350000)).toBe('13 500');
  });
});
