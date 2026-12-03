/** The live menu as the importer sees it: POS-owned fields plus what the diff must report. */
export interface StatePrice {
  id: string; label: string; minor: number; overrideMinor: number | null; posId: string | null; position: number;
  /** 'admin': a size the owner added; imports never remove it. Missing in snapshots taken before sizes existed = 'pos'. */
  source?: 'pos' | 'admin';
  labelOverride?: string | null;
  visible?: boolean;
}
export interface StateItem {
  id: string;
  posId: string | null;
  categoryId: string;
  name: string;            // source-language name from the POS (or seed)
  isAvailable: boolean;
  isArchived: boolean;
  /** the owner removed it; imports and rollbacks keep it off the menu */
  removedByOwner?: boolean;
  missingSyncs: number;
  photoKey: string | null;
  hasDescription: boolean;
  position: number;
  source: 'pos' | 'admin';
  prices: StatePrice[];
}
export interface StateCategory { id: string; parentId: string | null; posId: string | null; name: string; position: number }
export interface MenuState { venueId: string; lang: string; categories: StateCategory[]; items: StateItem[] }

/** A dish stays in its category when the file places it there: the same leaf category, or a file path that stops
 *  higher up the same branch (a POS with two levels, a menu the owner split into three). */
export function fitsPath(live: string[], file: string[], norm: (s: string) => string): boolean {
  if (!file.length) return true;
  if (norm(live[live.length - 1] ?? '') === norm(file[file.length - 1] ?? '')) return true;
  return file.length < live.length && file.every((p, i) => norm(p) === norm(live[i] ?? ''));
}

export function categoryPathOf(state: MenuState, categoryId: string): string[] {
  const byId = new Map(state.categories.map((c) => [c.id, c]));
  const path: string[] = [];
  let c = byId.get(categoryId);
  let guard = 0;
  while (c && guard++ < 10) { path.unshift(c.name); c = c.parentId ? byId.get(c.parentId) : undefined; }
  return path;
}
