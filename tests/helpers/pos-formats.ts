import { categoryPathOf, type MenuState } from '../../src/lib/import/state';

/**
 * Export files shaped like the POS systems sold in Georgia, built from a live menu. The shapes follow each vendor's
 * published import/export columns and the quirks seen in real exports (title rows, totals, decimal commas, sizes
 * written into names, variant rows under a product). They are models, not files taken from a vendor.
 */
export type Table = string[][];
interface Line { posId: string; name: string; path: string[]; label: string; minor: number; n: number }

function lines(state: MenuState): Line[] {
  const out: Line[] = [];
  let n = 0;
  for (const it of state.items.filter((i) => !i.isArchived && i.source === 'pos')) {
    const path = categoryPathOf(state, it.categoryId);
    for (const p of [...it.prices].sort((a, b) => a.position - b.position)) {
      out.push({ posId: String(1000 + n), name: it.name, path, label: p.label, minor: p.overrideMinor ?? p.minor, n: n++ });
    }
  }
  return out;
}
const dot = (m: number) => (m / 100).toFixed(m % 100 ? 2 : 0);
const comma = (m: number) => (m / 100).toFixed(2).replace('.', ',');
const named = (l: Line) => (l.label ? `${l.name} ${l.label}` : l.name);

/** Poster: product import/export columns. No product IDs in the import sheet; one row per size, size in the name; flat categories. */
export function posterProducts(state: MenuState): Table {
  return [
    ['Name', 'Category', 'Station', 'Barcode', 'Type', 'Price', 'Weight item', 'Tax'],
    ...lines(state).map((l) => [named(l), l.path[l.path.length - 1] ?? '', l.path[0] === 'სასმელები' ? 'Bar' : 'Kitchen', '', 'Dish', dot(l.minor), '0', '18%']),
  ];
}

/** iiko / Syrve nomenclature (Russian headers): article codes, group path with backslashes, decimal comma, cost column first. */
export function iikoNomenclature(state: MenuState): Table {
  const rows: Table = [['Артикул', 'Наименование', 'Тип', 'Себестоимость', 'Группа', 'Цена']];
  for (const l of lines(state)) rows.push([l.posId.padStart(5, '0'), named(l), 'Блюдо', comma(Math.round(l.minor * 0.3)), l.path.join('\\'), comma(l.minor)]);
  return rows;
}

/** Clopos-style: a GOODS row per product, then one MODIFICATION row per size whose name is the size. */
export function cloposVariants(state: MenuState): Table {
  const rows: Table = [['Type', 'Name', 'Price', 'Category', 'Station', 'Barcode']];
  const byItem = new Map<string, Line[]>();
  for (const l of lines(state)) byItem.set(`${l.path.join('>')}::${l.name}`, [...(byItem.get(`${l.path.join('>')}::${l.name}`) ?? []), l]);
  for (const ls of byItem.values()) {
    const first = ls[0]!;
    if (ls.length === 1 && !first.label) { rows.push(['GOODS', first.name, dot(first.minor), first.path.join(' > '), 'Kitchen', '']); continue; }
    rows.push(['GOODS', first.name, '', first.path.join(' > '), 'Kitchen', '']);
    for (const l of ls) rows.push(['MODIFICATION', l.label || 'Standard', dot(l.minor), '', '', '']);
  }
  return rows;
}

/** A Georgian back-office Excel report (SpaceM / FINA style): title rows above the header, ₾ in prices, a totals row. */
export function georgianReport(state: MenuState, venue = 'Erdinger Batumi'): Table {
  const ls = lines(state);
  return [
    [`მენიუ — ${venue}`, '', '', '', '', '', ''],
    ['თარიღი: 03.12.2026', '', '', '', '', '', ''],
    ['', '', '', '', '', '', ''],
    ['№', 'კოდი', 'დასახელება', 'კატეგორია', 'ქვეკატეგორია', 'ზომა', 'ფასი (₾)'],
    ...ls.map((l, i) => [String(i + 1), `G-${l.posId}`, l.name, l.path[0] ?? '', l.path[1] ?? '', l.label, `${comma(l.minor)} ₾`]),
    ['', '', 'სულ:', '', '', '', `${ls.length} პოზიცია`],
  ];
}

export const POS_FORMATS = { poster: posterProducts, iiko: iikoNomenclature, clopos: cloposVariants, report: georgianReport } as const;
