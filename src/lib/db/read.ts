import type { Db, Stmt } from './types';

/** Several SELECTs in one round trip to D1 (db.batch), each statement's rows in order. */
export async function readAll(db: Db, stmts: Stmt[]): Promise<unknown[][]> {
  const out = (await db.batch(stmts)) as { results?: unknown[] }[];
  return stmts.map((_, i) => out[i]?.results ?? []);
}

/** Rows grouped by a key, in their original order (push, not copy, so it stays linear). */
export function groupBy<T>(rows: readonly T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r); else m.set(k, [r]);
  }
  return m;
}
