/**
 * The shape every menu source produces. A file upload, a Poster API sync and a
 * Spacem API sync all become a MenuSnapshot; the preview, diff, apply and
 * rollback code never knows where a snapshot came from.
 */
export interface SnapshotPrice {
  label: string;      // "0.5 L", "bottle", "glass" or ''
  minor: number;      // tetri
  posId?: string;
}

export interface SnapshotItem {
  key: string;            // stable within one snapshot
  posId?: string;
  name: string;
  description?: string;
  categoryPath: string[]; // ['Dishes', 'Soups'] (root first)
  categoryPosId?: string;
  photoUrl?: string;
  prices: SnapshotPrice[];
  rows: number[];         // 1-based source rows, for messages
}

export interface SnapshotCategory {
  path: string[];
  posId?: string;
}

export type IssueLevel = 'error' | 'warning';

export type IssueCode =
  | 'missing_name'
  | 'price_not_a_number'
  | 'price_negative'
  | 'price_too_high'
  | 'duplicate_unmergeable'
  | 'price_zero'
  | 'count_drop'
  | 'missing_pos_ids'
  | 'sizes_from_names'
  | 'empty_file';

export interface Issue {
  level: IssueLevel;
  code: IssueCode;
  rows?: number[];
  message: string;
  /** values that make the message checkable: { value: '12,5,0', drop: 0.42 } */
  detail?: Record<string, string | number>;
}

export interface MenuSnapshot {
  adapter: string;
  lang: string;
  stableIds: boolean;      // true: match by POS ID; false: by name within category
  categories: SnapshotCategory[];
  items: SnapshotItem[];
  issues: Issue[];
  rowCount: number;
  /** file item key -> menu item id: pairs the owner confirmed as the same dish in the preview */
  links?: Record<string, string>;
}

export interface AdapterCapabilities {
  /** Items carry IDs that survive renames. */
  stableIds: boolean;
  /** The source can supply photo URLs. */
  photos: boolean;
  /** The source can send only what changed since a cursor. */
  incremental: boolean;
}

export interface MenuAdapter<Input> {
  id: string;
  label: string;
  capabilities: AdapterCapabilities;
  fetch(input: Input): Promise<MenuSnapshot>;
}

/** Columns the owner maps on first upload. */
export const MAPPABLE_FIELDS = [
  'name', 'category', 'subcategory', 'price', 'sizeLabel', 'posId', 'description', 'photoUrl',
] as const;
export type MappableField = (typeof MAPPABLE_FIELDS)[number];
export type ColumnMap = Partial<Record<MappableField, string>>; // field -> header text

export interface ImportProfileConfig {
  columns: ColumnMap;
  lang: string;              // language of the name column
  headerSignature: string;   // to pre-fill the mapping when the same export comes back
}
