import { parseCsv } from '../../csv';
import { normalizeRows } from '../normalize';
import type { ColumnMap, MenuAdapter, MenuSnapshot } from '../types';

export interface FileInput {
  /** CSV text. .xlsx is converted to CSV in the browser before upload. */
  csv: string;
  columns: ColumnMap;
  lang: string;
}

/** A POS export file (Spacem, Poster, iiko, r_keeper or a spreadsheet the owner keeps). */
export const fileAdapter: MenuAdapter<FileInput> = {
  id: 'file',
  label: 'Export file (.csv or .xlsx)',
  // a file may or may not carry IDs; normalizeRows decides per file and warns when it can't
  capabilities: { stableIds: true, photos: true, incremental: false },
  async fetch(input: FileInput): Promise<MenuSnapshot> {
    return normalizeRows(parseCsv(input.csv), input.columns, { lang: input.lang, adapter: 'file' });
  },
};
