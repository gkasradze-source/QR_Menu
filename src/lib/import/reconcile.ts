import { normName } from '../hash';
import { splitSizeFromName } from '../sizes';
import type { MenuDiff } from './diff';
import type { MenuState } from './state';
import type { MenuSnapshot } from './types';

/**
 * Helps the first imports find the dishes that are already on the menu.
 *
 * 1. A POS often writes the size into the name of a dish sold in one size ("Macallan 12 glass 50 ml"), while the
 *    menu has "Macallan 12" with the size "glass 50 ml". When the name without its size is a dish on the menu and the
 *    full name is not, the row is read as that dish with that size.
 * 2. Whatever still looks new is paired with a similar dish that is missing from the file, so the owner can say
 *    "same dish" in the preview. A confirmed pair keeps the dish's photo, translations and the name guests know.
 */

export function adoptSizesFromNames(snapshot: MenuSnapshot, state: MenuState): { snapshot: MenuSnapshot; adopted: number } {
  const live = new Set(state.items.filter((i) => !(i.source === 'admin' && !i.posId)).map((i) => normName(i.name)));
  let adopted = 0;
  const items = snapshot.items.map((s) => {
    if (s.prices.length !== 1 || s.prices[0]!.label || live.has(normName(s.name))) return s;
    const split = splitSizeFromName(s.name);
    if (!split || !live.has(normName(split.base))) return s;
    adopted++;
    return { ...s, name: split.base, prices: [{ ...s.prices[0]!, label: split.label }] };
  });
  return { snapshot: { ...snapshot, items }, adopted };
}

export interface PairSuggestion { key: string; itemId: string; fileName: string; menuName: string; score: number }

const words = (s: string) => s.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function similarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  // token overlap, plus credit for one name containing the other ("Khinkali" vs "Khinkali city style")
  const jac = inter / (A.size + B.size - inter);
  const na = normName(a), nb = normName(b);
  const contains = na.includes(nb) || nb.includes(na) ? 0.35 : 0;
  return Math.min(1, jac + contains);
}

/** One-to-one "is this the same dish?" suggestions between new rows and dishes missing from the file, best first. */
export function suggestPairs(diff: MenuDiff, state: MenuState, minScore = 0.5): PairSuggestion[] {
  const byId = new Map(state.items.map((i) => [i.id, i]));
  const all: PairSuggestion[] = [];
  for (const a of diff.added) {
    for (const m of diff.missing) {
      const live = byId.get(m.itemId);
      if (!live) continue;
      const score = similarity(a.name, live.name);
      if (score >= minScore) all.push({ key: a.key, itemId: m.itemId, fileName: a.name, menuName: live.name, score: Math.round(score * 100) / 100 });
    }
  }
  all.sort((x, y) => y.score - x.score);
  const usedKey = new Set<string>(), usedItem = new Set<string>();
  return all.filter((p) => {
    if (usedKey.has(p.key) || usedItem.has(p.itemId)) return false;
    usedKey.add(p.key); usedItem.add(p.itemId);
    return true;
  });
}
