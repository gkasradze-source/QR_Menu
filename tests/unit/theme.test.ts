import { describe, expect, it } from 'vitest';
import { parseTheme } from '../../src/lib/db/menu';

describe('venue theme: name and logo settings', () => {
  it('keeps a stored logo with its size and options', () => {
    const t = parseTheme(JSON.stringify({ style: 'night', logoKey: 'l/0123456789abcdef01234567.webp', logoW: 512, logoH: 128, logoHasName: true, logoPlate: true }));
    expect(t).toMatchObject({ logoKey: 'l/0123456789abcdef01234567.webp', logoW: 512, logoH: 128, logoHasName: true, logoPlate: true });
  });
  it('drops the old version name, accent and featured dish (the light/dark look replaced them)', () => {
    const t = parseTheme(JSON.stringify({ style: 'plate', accent: '#123456', featured: 'i1', photos: false }));
    expect(t).toEqual({ photos: false });
  });
  it('older logos without a size are treated as square; options default off', () => {
    expect(parseTheme(JSON.stringify({ logoKey: 'l/0123456789abcdef01234567.webp' }))).toMatchObject({ logoW: 192, logoH: 192, logoHasName: false, logoPlate: false });
  });
  it('drops a malformed logo key and every logo option with it', () => {
    const t = parseTheme(JSON.stringify({ logoKey: '../secret', logoW: 10, logoHasName: true }));
    expect(t.logoKey).toBeUndefined();
    expect(t.logoHasName).toBeUndefined();
  });
});
