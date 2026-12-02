import type { Issue, MenuSnapshot } from './types';
import type { MenuState } from './state';

export const COUNT_DROP_WARN = 0.3;
const NO_ACK = new Set<string>(['sizes_from_names']);

export interface Validation {
  errors: Issue[];
  warnings: Issue[];
  /** codes the owner must tick before Apply is enabled */
  ackRequired: string[];
}

export function validate(snapshot: MenuSnapshot, current: MenuState | null): Validation {
  const errors = snapshot.issues.filter((i) => i.level === 'error');
  const warnings = snapshot.issues.filter((i) => i.level === 'warning');
  const activeNow = current ? current.items.filter((i) => !i.isArchived).length : 0;
  if (activeNow > 0) {
    const drop = (activeNow - snapshot.items.length) / activeNow;
    if (drop > COUNT_DROP_WARN) {
      warnings.push({
        level: 'warning', code: 'count_drop',
        message: `The file has ${snapshot.items.length} items, ${Math.round(drop * 100)}% fewer than the ${activeNow} on the menu now. Check that this is the full export, not one category.`,
        detail: { before: activeNow, after: snapshot.items.length, drop: Math.round(drop * 100) },
      });
    }
  }
  // joining "Saperavi glass" and "Saperavi bottle" is shown in the preview but doesn't need a tick on every import
  const ackRequired = [...new Set(warnings.filter((w) => !NO_ACK.has(w.code)).map((w) => w.code))];
  return { errors, warnings, ackRequired };
}

export function canApply(v: Validation, acknowledged: string[]): boolean {
  return v.errors.length === 0 && v.ackRequired.every((c) => acknowledged.includes(c));
}
