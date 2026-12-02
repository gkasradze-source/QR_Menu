import { describe, expect, it } from 'vitest';
import { parseCsv, sniffDelimiter, toCsv } from '../../src/lib/csv';

describe('csv', () => {
  it('sniffs ; , and tab', () => {
    expect(sniffDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(sniffDelimiter('a,b,c')).toBe(',');
    expect(sniffDelimiter('a\tb\tc')).toBe('\t');
  });
  it('handles quotes, embedded delimiters, newlines and a BOM', () => {
    const rows = parseCsv('﻿name,price\n"Caesar salad, with chicken",23\n"Say ""hi""\nthere",1\n\n');
    expect(rows).toEqual([['name', 'price'], ['Caesar salad, with chicken', '23'], ['Say "hi"\nthere', '1']]);
  });
  it('round-trips', () => {
    const t = [['a', 'b,c'], ['"q"', '1']];
    expect(parseCsv(toCsv(t))).toEqual(t);
  });
});
