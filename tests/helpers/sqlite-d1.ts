import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Blobs, Db, Stmt } from '../../src/lib/db/types';

/** A D1-shaped wrapper over node:sqlite so import logic runs against the real schema in tests. */
export function makeDb(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  const dir = join(import.meta.dirname, '../../migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) raw.exec(readFileSync(join(dir, f), 'utf8'));
  const norm = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined ? null : v);
  const prepare = (sql: string): Stmt => {
    let params: unknown[] = [];
    const s: Stmt & { _exec(): unknown } = {
      bind(...values: unknown[]) { params = values.map(norm); return s; },
      async all<T>() { return { results: raw.prepare(sql).all(...(params as never[])) as T[] }; },
      async first<T>() { return (raw.prepare(sql).get(...(params as never[])) as T) ?? null; },
      async run() { return raw.prepare(sql).run(...(params as never[])); },
      // like D1's batch: a SELECT gives its rows, anything else runs
      _exec() {
        const st = raw.prepare(sql);
        return /^\s*(SELECT|WITH)\b/i.test(sql) ? { results: st.all(...(params as never[])) } : (st.run(...(params as never[])), { results: [] });
      },
    };
    return s;
  };
  return {
    raw,
    prepare,
    async batch(stmts: Stmt[]) {
      raw.exec('BEGIN');
      try {
        const out = stmts.map((st) => (st as Stmt & { _exec(): unknown })._exec());
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}

export function makeBlobs(): Blobs & { store: Map<string, string | ArrayBuffer | Uint8Array> } {
  const store = new Map<string, string | ArrayBuffer | Uint8Array>();
  return {
    store,
    async put(key, value) { store.set(key, value); return {}; },
    async delete(keys) { for (const k of Array.isArray(keys) ? keys : [keys]) store.delete(k); return undefined; },
    async get(key) {
      const v = store.get(key);
      if (v == null) return null;
      return {
        async text() { return typeof v === 'string' ? v : new TextDecoder().decode(v as ArrayBuffer); },
        async arrayBuffer() { return typeof v === 'string' ? new TextEncoder().encode(v).buffer as ArrayBuffer : (v as ArrayBuffer); },
      };
    },
  };
}
