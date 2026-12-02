/**
 * .xlsx -> rows, in the browser, before upload. Reads the first sheet only;
 * shared strings, inline strings, numbers and booleans. No formulas are evaluated
 * (Excel stores each formula's last value, which is what we read).
 */
import { unzipSync, strFromU8 } from 'fflate';

const colIndex = (ref: string) => {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

export function xlsxToRows(data: Uint8Array, parse: (xml: string) => Document): string[][] {
  const files = unzipSync(data, { filter: (f) => f.name.startsWith('xl/') });
  const read = (p: string) => (files[p] ? strFromU8(files[p]!) : null);
  const wb = read('xl/workbook.xml');
  if (!wb) throw new Error('not_xlsx');
  const wbDoc = parse(wb);
  const firstSheet = wbDoc.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const rels = read('xl/_rels/workbook.xml.rels');
  if (rels && rid) {
    for (const r of Array.from(parse(rels).getElementsByTagName('Relationship'))) {
      if (r.getAttribute('Id') === rid) {
        const t = r.getAttribute('Target') ?? '';
        sheetPath = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
      }
    }
  }
  const shared: string[] = [];
  const ss = read('xl/sharedStrings.xml');
  if (ss) for (const si of Array.from(parse(ss).getElementsByTagName('si'))) {
    shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
  }
  const sheet = read(sheetPath);
  if (!sheet) throw new Error('no_sheet');
  const rows: string[][] = [];
  for (const row of Array.from(parse(sheet).getElementsByTagName('row'))) {
    const out: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const i = colIndex(c.getAttribute('r') ?? 'A');
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('');
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      // binary floats like 1.8999999999999999 come back as the price the owner typed
      else val = v !== '' && Number.isFinite(Number(v)) ? String(Number(Number(v).toPrecision(12))) : v;
      while (out.length < i) out.push('');
      out[i] = val;
    }
    const r = Number(row.getAttribute('r') ?? rows.length + 1) - 1;
    while (rows.length < r) rows.push([]);
    rows.push(out);
  }
  const width = Math.max(0, ...rows.map((r) => r.length));
  return rows.filter((r) => r.some((x) => x.trim() !== '')).map((r) => [...r, ...Array(width - r.length).fill('')]);
}
