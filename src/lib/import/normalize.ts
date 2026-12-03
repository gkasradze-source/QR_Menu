import { MAX_PRICE_MINOR, parsePrice } from '../money';
import { normName } from '../hash';
import { splitSizeFromName } from '../sizes';
import type { ColumnMap, Issue, MenuSnapshot, SnapshotCategory, SnapshotItem, SnapshotPrice } from './types';

export const NO_POS_ID_WARN_SHARE = 0.2;

interface Row {
  row: number; // 1-based line in the file, header = 1
  name: string;
  categoryPath: string[];
  priceRaw: string;
  label: string;
  posId: string;
  description: string;
  photoUrl: string;
}

const clean = (s: string | undefined) => (s ?? '').replace(/[ \s]+/g, ' ').trim();

export function headerSignature(header: string[]): string {
  return header.map((h) => normName(h)).join('|');
}

/** Guess a mapping from header names in English, Georgian and Russian. */
export function guessColumns(header: string[]): ColumnMap {
  const tests: [keyof ColumnMap, RegExp][] = [
    ['posId', /^(pos ?id|id|sku|code|article|артикул|код|კოდი|product ?id|item ?id)$/i],
    ['subcategory', /(sub ?category|sub ?group|подкатегория|подгруппа|ქვეკატეგორია|ქვეჯგუფი)/i],
    ['category', /(category|group|категория|группа|раздел|კატეგორია|ჯგუფი|section)/i],
    ['sizeLabel', /(size|portion|volume|variant|label|объ[её]м|размер|ზომა|მოცულობა)/i],
    ['price', /(price|цена|სტოიმ|ფასი|amount)/i],
    ['description', /(description|описание|აღწერა|details)/i],
    ['photoUrl', /(photo|image|picture|фото|სურათი|img)/i],
    ['name', /(name|item|dish|product|title|название|наименование|блюдо|დასახელება|სახელი|კერძი)/i],
  ];
  const map: ColumnMap = {};
  const used = new Set<string>();
  for (const [field, re] of tests) {
    const h = header.find((x) => !used.has(x) && re.test(x.trim()));
    if (h) { map[field] = h; used.add(h); }
  }
  // "Cost" is usually the purchase cost next to the sale price; only take it when there is no price column
  if (!map.price) { const h = header.find((x) => !used.has(x) && /(cost|стоимость)/i.test(x.trim())); if (h) map.price = h; }
  return map;
}

/** Back-office reports put a title, a date or a blank line above the header. The header is the first of the top rows
 *  in which a name and a price column can be recognised; rows above it are dropped. */
export function trimToHeader(table: string[][]): string[][] {
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    const g = guessColumns((table[i] ?? []).map((h) => h.trim()));
    if (g.name && g.price) return i ? table.slice(i) : table;
  }
  return table;
}

const TYPE_HEADER = /^(type|row ?type|тип|ტიპი)$/i;
const VARIANT_TYPE = /^(modification|modifier|variant|модификац|модификатор|მოდიფიკ|ვარიანტ)/i;

/** A totals line at the bottom of a report ("Итого", "სულ:", "Total"), not a dish. */
const TOTAL_ROW = /^(итого|всего|total|subtotal|grand total|სულ|ჯამი)(?=$|[\s:.])/iu;

function splitPath(category: string, sub: string): string[] {
  const parts = category.split(/\s*(?:>|»|\\)\s*/).map(clean).filter(Boolean);
  if (sub) parts.push(sub);
  return parts;
}

/**
 * Rows -> MenuSnapshot. Row-level blocking issues are collected, not thrown,
 * so the owner sees every problem at once.
 */
export function normalizeRows(table: string[][], columns: ColumnMap, opts: { lang: string; adapter?: string }): MenuSnapshot {
  const issues: Issue[] = [];
  const [header = [], ...body] = trimToHeader(table);
  const idx = (f: keyof ColumnMap) => {
    const h = columns[f];
    return h == null ? -1 : header.findIndex((x) => x.trim() === h.trim());
  };
  const ix = {
    name: idx('name'), category: idx('category'), subcategory: idx('subcategory'), price: idx('price'),
    sizeLabel: idx('sizeLabel'), posId: idx('posId'), description: idx('description'), photoUrl: idx('photoUrl'),
  };
  const get = (r: string[], i: number) => (i >= 0 ? clean(r[i]) : '');
  // Some POS (Clopos, iiko modifiers) list a product row, then one row per size whose name is the size. A "Type"
  // column marks those rows; they become sizes of the product above them.
  const typeIx = header.findIndex((h) => TYPE_HEADER.test(h.trim()));
  const isVariant = (r: string[]) => typeIx >= 0 && VARIANT_TYPE.test(clean(r[typeIx]));

  const rows: Row[] = [];
  let parent: Row | null = null;
  let parentRow: Row | null = null;
  body.forEach((r, n) => {
    if (isVariant(r) && parent) {
      const v: Row = { ...parent, row: n + 2, label: get(r, ix.sizeLabel) || get(r, ix.name), priceRaw: ix.price >= 0 ? (r[ix.price] ?? '').trim() : '', posId: get(r, ix.posId) || '' };
      // the product row itself only named the dish: it has no price of its own once it has sizes
      if (parentRow && !parentRow.priceRaw) { rows.splice(rows.indexOf(parentRow), 1); parentRow = null; }
      rows.push(v);
      return;
    }
    const row: Row = {
      row: n + 2,
      name: get(r, ix.name),
      categoryPath: splitPath(get(r, ix.category), get(r, ix.subcategory)),
      priceRaw: ix.price >= 0 ? (r[ix.price] ?? '').trim() : '',
      label: get(r, ix.sizeLabel),
      posId: get(r, ix.posId),
      description: get(r, ix.description),
      photoUrl: get(r, ix.photoUrl),
    };
    if (!row.name && !row.priceRaw && !row.posId) return; // blank or a heading row
    if (TOTAL_ROW.test(row.name) || (!row.name && TOTAL_ROW.test(r.join(' ').trim()))) return;
    rows.push(row);
    parent = row; parentRow = row;
  });

  if (rows.length === 0) {
    issues.push({ level: 'error', code: 'empty_file', message: 'The file has no menu rows under the header.' });
  }

  // 1. per-row checks and price parsing
  const priced: (Row & { minor: number })[] = [];
  for (const r of rows) {
    if (!r.name) {
      issues.push({ level: 'error', code: 'missing_name', rows: [r.row], message: `Row ${r.row} has no name.` });
      continue;
    }
    const p = parsePrice(r.priceRaw);
    if (!p.ok) {
      if (p.reason === 'negative') {
        issues.push({ level: 'error', code: 'price_negative', rows: [r.row], message: `Row ${r.row} (${r.name}): price "${r.priceRaw}" is negative.`, detail: { value: r.priceRaw } });
      } else {
        issues.push({ level: 'error', code: 'price_not_a_number', rows: [r.row], message: `Row ${r.row} (${r.name}): price "${r.priceRaw}" is not a number.`, detail: { value: r.priceRaw } });
      }
      continue;
    }
    if (p.minor > MAX_PRICE_MINOR) {
      issues.push({ level: 'error', code: 'price_too_high', rows: [r.row], message: `Row ${r.row} (${r.name}): price "${r.priceRaw}" is over ₾100,000.`, detail: { value: r.priceRaw } });
      continue;
    }
    if (p.minor === 0) {
      issues.push({ level: 'warning', code: 'price_zero', rows: [r.row], message: `Row ${r.row} (${r.name}) has a price of 0.` });
    }
    priced.push({ ...r, minor: p.minor });
  }

  // 2. sizes written into the name ("Saperavi glass" / "Saperavi bottle", "Erdinger 0.5 L"). Only rows with an
  // empty size column are read, and only when at least two rows of the same category then share a name, so a
  // single "Borjomi 0.5" keeps its name as the POS has it.
  const catKey = (r: Row) => r.categoryPath.map(normName).join('>');
  const splits = new Map<Row, { base: string; label: string }>();
  const share = new Map<string, { rows: number; split: number }>();
  const bump = (k: string, split: boolean) => { const c = share.get(k) ?? { rows: 0, split: 0 }; c.rows++; if (split) c.split++; share.set(k, c); };
  for (const r of priced) {
    if (r.label) continue;
    const sp = splitSizeFromName(r.name);
    if (sp) { splits.set(r, sp); bump(`${catKey(r)}::${normName(sp.base)}`, true); } else bump(`${catKey(r)}::${normName(r.name)}`, false);
  }
  let sizesFromNames = 0;
  for (const [r, sp] of splits) {
    const c = share.get(`${catKey(r)}::${normName(sp.base)}`)!;
    if (c.rows < 2) continue;
    r.name = sp.base; r.label = sp.label; sizesFromNames++;
  }
  if (sizesFromNames) {
    issues.push({
      level: 'warning', code: 'sizes_from_names',
      message: `${sizesFromNames} rows had the size in the dish name (like “Saperavi glass” and “Saperavi bottle”), so they were joined into dishes with sizes. Check them in the list below.`,
      detail: { rows: sizesFromNames },
    });
  }

  // 3. group: same POS ID, then same name within the same category
  type Group = { rows: (Row & { minor: number })[] };
  const groups: Group[] = [];
  const byPos = new Map<string, Group>();
  const byName = new Map<string, Group>();
  const nameKey = (r: Row) => `${r.categoryPath.map(normName).join('>')}::${normName(r.name)}`;
  for (const r of priced) {
    let g = r.posId ? byPos.get(r.posId) : undefined;
    if (!g) g = byName.get(nameKey(r));
    if (!g) { g = { rows: [] }; groups.push(g); }
    g.rows.push(r);
    if (r.posId && !byPos.has(r.posId)) byPos.set(r.posId, g);
    if (!byName.has(nameKey(r))) byName.set(nameKey(r), g);
  }

  // 4. build items; a group whose rows share a size label cannot become one item
  const items: SnapshotItem[] = [];
  for (const g of groups) {
    const labels = new Map<string, number>();
    let clash: number[] | null = null;
    for (const r of g.rows) {
      const k = normName(r.label);
      if (labels.has(k)) { clash = [labels.get(k)!, r.row]; break; }
      labels.set(k, r.row);
    }
    const first = g.rows[0]!;
    if (clash) {
      issues.push({
        level: 'error', code: 'duplicate_unmergeable', rows: clash,
        message: `Rows ${clash[0]} and ${clash[1]} are both "${first.name}"${first.label ? ` (${first.label})` : ''}${first.categoryPath.length ? ` in ${first.categoryPath.join(' › ')}` : ''} with the same size label, so they can't be merged. Give them different size labels or remove one.`,
      });
      continue;
    }
    const prices: SnapshotPrice[] = g.rows.map((r) => ({ label: r.label, minor: r.minor, ...(r.posId ? { posId: r.posId } : {}) }));
    const posId = g.rows.find((r) => r.posId)?.posId;
    const description = g.rows.find((r) => r.description)?.description;
    const photoUrl = g.rows.find((r) => r.photoUrl)?.photoUrl;
    items.push({
      key: posId ? `pos:${posId}` : `name:${nameKey(first)}`,
      ...(posId ? { posId } : {}),
      name: first.name,
      ...(description ? { description } : {}),
      categoryPath: first.categoryPath.length ? first.categoryPath : ['Menu'],
      ...(photoUrl ? { photoUrl } : {}),
      prices,
      rows: g.rows.map((r) => r.row),
    });
  }

  // 5. categories in first-seen order, parents before children
  const categories: SnapshotCategory[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    for (let d = 1; d <= it.categoryPath.length; d++) {
      const path = it.categoryPath.slice(0, d);
      const k = path.map(normName).join('>');
      if (!seen.has(k)) { seen.add(k); categories.push({ path }); }
    }
  }

  // 6. POS ID coverage decides the matching mode
  const withId = rows.filter((r) => r.posId).length;
  const noId = rows.length ? 1 - withId / rows.length : 0;
  const stableIds = rows.length > 0 && noId <= NO_POS_ID_WARN_SHARE;
  if (rows.length > 0 && noId > NO_POS_ID_WARN_SHARE) {
    issues.push({
      level: 'warning', code: 'missing_pos_ids',
      message: `${Math.round(noId * 100)}% of rows have no POS ID, so dishes will be matched by name. Renaming a dish in the POS will then make it look new, and its photo, tags and translations stay with the old name.`,
      detail: { share: Math.round(noId * 100) },
    });
  }

  return { adapter: opts.adapter ?? 'file', lang: opts.lang, stableIds, categories, items, issues, rowCount: rows.length };
}
