import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsv } from '../../src/lib/csv';
import { guessColumns, normalizeRows } from '../../src/lib/import/normalize';
import type { ColumnMap } from '../../src/lib/import/types';

const fx = (f: string) => parseCsv(readFileSync(join(import.meta.dirname, '../fixtures', f), 'utf8'));
const MAP_A: ColumnMap = { posId: 'Article', name: 'Product', category: 'Group', subcategory: 'Subgroup', sizeLabel: 'Portion', price: 'Sale price', description: 'Notes' };

describe('column guessing', () => {
  it('maps English, Georgian and Russian headers', () => {
    expect(guessColumns(['Article', 'Product', 'Group', 'Subgroup', 'Portion', 'Sale price'])).toEqual({ posId: 'Article', name: 'Product', category: 'Group', subcategory: 'Subgroup', sizeLabel: 'Portion', price: 'Sale price' });
    expect(guessColumns(['კოდი', 'დასახელება', 'კატეგორია', 'ფასი'])).toEqual({ posId: 'კოდი', name: 'დასახელება', category: 'კატეგორია', price: 'ფასი' });
    expect(guessColumns(['Артикул', 'Наименование', 'Категория', 'Цена', 'Объём'])).toMatchObject({ posId: 'Артикул', name: 'Наименование', price: 'Цена', sizeLabel: 'Объём' });
  });
});

describe('variant merging', () => {
  it('rows sharing a POS ID become one item with several prices', () => {
    const s = normalizeRows(fx('pos-export-a.csv'), MAP_A, { lang: 'ka' });
    expect(s.issues).toEqual([]);
    expect(s.stableIds).toBe(true);
    expect(s.items).toHaveLength(8);
    const vodka = s.items.find((i) => i.posId === 'V-301')!;
    expect(vodka.prices).toEqual([{ label: 'bottle', minor: 9500, posId: 'V-301' }, { label: 'glass', minor: 1900, posId: 'V-301' }]);
    const dunkel = s.items.find((i) => i.posId === 'B-401')!;
    expect(dunkel.prices.map((p) => [p.label, p.minor])).toEqual([['0.3 L', 900], ['0.5 L', 1100], ['1 L', 2200]]);
    expect(dunkel.categoryPath).toEqual(['Beverages', 'Draught Beer']);
    expect(s.items.find((i) => i.posId === 'K-103')!.prices[0]!.minor).toBe(170);
  });
  it('rows with no ID merge by name within the same category', () => {
    const t = fx('no-ids-variants.csv').slice(0, 5);
    const s = normalizeRows(t, { name: 'Name', category: 'Category', sizeLabel: 'Size', price: 'Price' }, { lang: 'en' });
    expect(s.items.map((i) => [i.name, i.prices.map((p) => `${p.label}=${p.minor}`).join(' ')]))
      .toEqual([['Tsinandali', 'glass=1000 bottle=4500'], ['Saperavi', 'glass=1500 bottle=7000']]);
  });
  it('the same name in two categories stays two items', () => {
    const s = normalizeRows([['n', 'c', 'p'], ['BBQ', 'Sauces', '4'], ['BBQ', 'Grill', '30']], { name: 'n', category: 'c', price: 'p' }, { lang: 'en' });
    expect(s.items).toHaveLength(2);
  });
  it('category "A > B" is a path', () => {
    const s = normalizeRows([['n', 'c', 'p'], ['Scotch one', 'Beverages > Whisky > Scotch', '20']], { name: 'n', category: 'c', price: 'p' }, { lang: 'en' });
    expect(s.categories.map((c) => c.path.join('/'))).toEqual(['Beverages', 'Beverages/Whisky', 'Beverages/Whisky/Scotch']);
  });
});

describe('blocking rules', () => {
  const s = normalizeRows(fx('errors.csv'), { posId: 'id', name: 'name', category: 'category', price: 'price' }, { lang: 'en' });
  const codes = s.issues.filter((i) => i.level === 'error').map((i) => `${i.code}@${i.rows?.join('+')}`);
  it('negative price', () => expect(codes).toContain('price_negative@2'));
  it('non-numeric price', () => expect(codes).toContain('price_not_a_number@3'));
  it('price over ₾100,000', () => expect(codes).toContain('price_too_high@4'));
  it('duplicate that cannot be merged', () => expect(codes).toContain('duplicate_unmergeable@5+6'));
  it('missing name', () => expect(codes).toContain('missing_name@7'));
  it('₾100,000 exactly is allowed', () => {
    const ok = normalizeRows([['n', 'p'], ['Big', '100000']], { name: 'n', price: 'p' }, { lang: 'en' });
    expect(ok.issues.filter((i) => i.level === 'error')).toEqual([]);
  });
  it('a duplicate with the same size label is blocked even without IDs', () => {
    const t = normalizeRows(fx('no-ids-variants.csv'), { name: 'Name', category: 'Category', sizeLabel: 'Size', price: 'Price' }, { lang: 'en' });
    expect(t.issues.some((i) => i.code === 'duplicate_unmergeable' && i.rows?.join() === '4,6')).toBe(true);
  });
});

describe('warning rules', () => {
  it('zero price warns', () => {
    const s = normalizeRows(fx('warnings.csv'), { name: 'name', category: 'category', price: 'price' }, { lang: 'en' });
    expect(s.issues.find((i) => i.code === 'price_zero')).toMatchObject({ level: 'warning', rows: [2] });
  });
  it('more than 20% rows without POS ID switches to name matching and warns', () => {
    const s = normalizeRows(fx('warnings.csv'), { name: 'name', category: 'category', price: 'price' }, { lang: 'en' });
    expect(s.stableIds).toBe(false);
    expect(s.issues.find((i) => i.code === 'missing_pos_ids')?.message).toMatch(/matched by name/);
  });
  it('exactly 20% without ID still uses IDs', () => {
    const rows = [['id', 'n', 'p'], ['1', 'a', '1'], ['2', 'b', '1'], ['3', 'c', '1'], ['4', 'd', '1'], ['', 'e', '1']];
    const s = normalizeRows(rows, { posId: 'id', name: 'n', price: 'p' }, { lang: 'en' });
    expect(s.stableIds).toBe(true);
    expect(s.issues.some((i) => i.code === 'missing_pos_ids')).toBe(false);
  });
});

describe('real-world export quirks', () => {
  it('prefers the sale price over a cost column, skips title rows and totals', async () => {
    const { guessColumns, normalizeRows, trimToHeader } = await import('../../src/lib/import/normalize');
    expect(guessColumns(['Code', 'Name', 'Cost', 'Price']).price).toBe('Price');
    expect(guessColumns(['Name', 'Cost']).price).toBe('Cost');
    const t = [['Menu report'], [''], ['Code', 'Name', 'Category', 'Price'], ['1', 'Khinkali', 'Food', '1.90'], ['', 'Total:', '', '1.90']];
    expect(trimToHeader(t)[0]).toEqual(['Code', 'Name', 'Category', 'Price']);
    const s = normalizeRows(t, { posId: 'Code', name: 'Name', category: 'Category', price: 'Price' }, { lang: 'en' });
    expect(s.items.map((i) => i.name)).toEqual(['Khinkali']);
  });
  it('reads variant rows under a product as its sizes', async () => {
    const { normalizeRows } = await import('../../src/lib/import/normalize');
    const s = normalizeRows([
      ['Type', 'Name', 'Price', 'Category'],
      ['GOODS', 'Saperavi', '', 'Wine'], ['MODIFICATION', 'Glass 150 ml', '12', ''], ['MODIFICATION', 'Bottle 750 ml', '55', ''],
      ['GOODS', 'Borjomi', '4', 'Soft drinks'],
    ], { name: 'Name', price: 'Price', category: 'Category' }, { lang: 'en' });
    expect(s.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(s.items.map((i) => [i.name, i.categoryPath, i.prices.map((p) => `${p.label}=${p.minor}`)])).toEqual([
      ['Saperavi', ['Wine'], ['Glass 150 ml=1200', 'Bottle 750 ml=5500']],
      ['Borjomi', ['Soft drinks'], ['=400']],
    ]);
  });
});
