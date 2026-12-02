import { normName } from '../hash';
import type { MenuSnapshot, SnapshotItem } from './types';
import { categoryPathOf, type MenuState, type StateItem } from './state';

export const ARCHIVE_AFTER_MISSES = 2;

export interface PriceChange { label: string; from: number | null; to: number | null }
export interface DiffChanged {
  itemId: string;
  key: string;
  name: string;
  renamedFrom?: string;
  movedFrom?: string[];
  movedTo?: string[];
  prices: PriceChange[];
  hasPhoto: boolean;
  restored: boolean;    // was archived, back in the file
}
export interface DiffMissing { itemId: string; name: string; missesAfter: number; willArchive: boolean }
export interface MenuDiff {
  added: { key: string; name: string; categoryPath: string[]; prices: { label: string; minor: number }[] }[];
  changed: DiffChanged[];
  unchanged: number;
  missing: DiffMissing[];
  /** in the file, but the owner removed them: they stay off the menu */
  keptRemoved: { itemId: string; name: string }[];
  photosKept: number;
  /** snapshot item key -> existing item id */
  matches: Record<string, string>;
}

const priceKey = (label: string) => normName(label);

/**
 * Match snapshot items to live items: POS ID first, then name within the same
 * category path, then a name that is unique across the whole menu (covers a
 * category renamed in the POS, and the first import over seed data that had no IDs).
 */
export function matchItems(snapshot: MenuSnapshot, state: MenuState): Map<string, StateItem> {
  const out = new Map<string, StateItem>();
  const taken = new Set<string>();
  // dishes the owner added by hand (admin, no POS ID) belong to the owner: an import never adopts, renames or reprices them
  const pool = state.items.filter((i) => !(i.source === 'admin' && !i.posId));
  const byPos = new Map(pool.filter((i) => i.posId).map((i) => [i.posId!, i]));
  // pairs the owner confirmed in the preview come first
  const poolById = new Map(pool.map((i) => [i.id, i]));
  for (const [key, id] of Object.entries(snapshot.links ?? {})) {
    const hit = poolById.get(id);
    if (hit && !taken.has(hit.id) && snapshot.items.some((s) => s.key === key)) { out.set(key, hit); taken.add(hit.id); }
  }
  if (snapshot.stableIds) {
    for (const s of snapshot.items) {
      const hit = s.posId ? byPos.get(s.posId) : undefined;
      if (!out.has(s.key) && hit && !taken.has(hit.id)) { out.set(s.key, hit); taken.add(hit.id); }
    }
  }
  const pathKey = (p: string[]) => p.map(normName).join('>');
  const byPathName = new Map<string, StateItem[]>();
  const byName = new Map<string, StateItem[]>();
  for (const i of pool) {
    const k1 = `${pathKey(categoryPathOf(state, i.categoryId))}::${normName(i.name)}`;
    const k2 = normName(i.name);
    byPathName.set(k1, [...(byPathName.get(k1) ?? []), i]);
    byName.set(k2, [...(byName.get(k2) ?? []), i]);
  }
  const tailKey = (p: string[]) => normName(p[p.length - 1] ?? '');
  for (const s of snapshot.items) {
    if (out.has(s.key)) continue;
    // in ID mode an item that has an ID but isn't found by it may still be the seed copy without an ID
    const candidates = (byPathName.get(`${pathKey(s.categoryPath)}::${normName(s.name)}`) ?? [])
      .filter((i) => !taken.has(i.id) && (!snapshot.stableIds || !i.posId));
    let hit = candidates[0];
    if (!hit) {
      // same leaf category name, any parent (sections are admin-arranged)
      const all = (byName.get(normName(s.name)) ?? []).filter((i) => !taken.has(i.id) && (!snapshot.stableIds || !i.posId));
      const sameLeaf = all.filter((i) => tailKey(categoryPathOf(state, i.categoryId)) === tailKey(s.categoryPath));
      hit = sameLeaf.length === 1 ? sameLeaf[0] : all.length === 1 ? all[0] : undefined;
    }
    if (hit) { out.set(s.key, hit); taken.add(hit.id); }
  }
  return out;
}

function priceChanges(s: SnapshotItem, live: StateItem): PriceChange[] {
  const changes: PriceChange[] = [];
  // sizes the owner added aren't the POS's, so they are neither changed nor removed by a file
  const pos = live.prices.filter((p) => p.source !== 'admin');
  const liveBy = new Map(pos.map((p) => [priceKey(p.label), p]));
  const seen = new Set<string>();
  for (const p of s.prices) {
    const k = priceKey(p.label);
    seen.add(k);
    const l = liveBy.get(k);
    if (!l) changes.push({ label: p.label, from: null, to: p.minor });
    else if (l.minor !== p.minor) changes.push({ label: p.label, from: l.minor, to: p.minor });
  }
  for (const l of pos) if (!seen.has(priceKey(l.label))) changes.push({ label: l.label, from: l.minor, to: null });
  return changes;
}

export function diffMenu(snapshot: MenuSnapshot, state: MenuState): MenuDiff {
  const matches = matchItems(snapshot, state);
  const diff: MenuDiff = { added: [], changed: [], unchanged: 0, missing: [], keptRemoved: [], photosKept: 0, matches: {} };
  for (const s of snapshot.items) {
    const live = matches.get(s.key);
    if (!live) {
      diff.added.push({ key: s.key, name: s.name, categoryPath: s.categoryPath, prices: s.prices.map((p) => ({ label: p.label, minor: p.minor })) });
      continue;
    }
    diff.matches[s.key] = live.id;
    if (live.photoKey) diff.photosKept++;
    if (live.removedByOwner) { diff.keptRemoved.push({ itemId: live.id, name: live.name }); continue; }
    const prices = priceChanges(s, live);
    const renamed = live.name.trim() !== s.name.trim();
    const livePath = categoryPathOf(state, live.categoryId);
    const moved = normName(livePath[livePath.length - 1] ?? '') !== normName(s.categoryPath[s.categoryPath.length - 1] ?? '');
    if (prices.length || renamed || moved || live.isArchived) {
      diff.changed.push({
        itemId: live.id, key: s.key, name: s.name,
        ...(renamed ? { renamedFrom: live.name } : {}),
        ...(moved ? { movedFrom: livePath, movedTo: s.categoryPath } : {}),
        prices, hasPhoto: !!live.photoKey, restored: live.isArchived,
      });
    } else diff.unchanged++;
  }
  const matched = new Set(Object.values(diff.matches));
  for (const i of state.items) {
    // items the owner added by hand are never archived by an import
    if (matched.has(i.id) || i.isArchived || i.source === 'admin') continue;
    const missesAfter = i.missingSyncs + 1;
    diff.missing.push({ itemId: i.id, name: i.name, missesAfter, willArchive: missesAfter >= ARCHIVE_AFTER_MISSES });
  }
  return diff;
}
