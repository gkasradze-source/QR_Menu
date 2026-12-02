import type { MenuAdapter, MenuSnapshot, SnapshotItem } from '../types';

/**
 * Poster POS (joinposter.com) adapter, stubbed.
 *
 * It shows how a POS API plugs into the same pipeline as a file: map the
 * vendor's products to SnapshotItems and return a MenuSnapshot. The preview,
 * diff, apply and rollback screens need no change.
 *
 * Not connected on purpose: connecting needs the venue's own authorisation
 * (OAuth application approved by Poster and by the venue). We never log in
 * to a POS back office or scrape it.
 */
export interface PosterInput {
  /** OAuth access token granted by the venue. */
  accessToken: string;
  account: string;
  lang: string;
  /** Injected for tests; defaults to global fetch once the connection is built. */
  fetchImpl?: typeof fetch;
}

/** The subset of Poster's menu.getProducts response we would read. */
export interface PosterProduct {
  product_id: string;
  product_name: string;
  category_name: string;
  photo?: string | null;
  price?: Record<string, string>;           // spot id -> price in tetri as a string
  modifications?: { modificator_id: string; modificator_name: string; spots: { price: string }[] }[];
  hidden?: string;
}

export function posterProductsToSnapshot(products: PosterProduct[], lang: string): MenuSnapshot {
  const items: SnapshotItem[] = products.filter((p) => p.hidden !== '1').map((p, n) => {
    const prices = p.modifications?.length
      ? p.modifications.map((m) => ({ label: m.modificator_name, minor: Number(m.spots[0]?.price ?? 0), posId: m.modificator_id }))
      : [{ label: '', minor: Number(Object.values(p.price ?? {})[0] ?? 0) }];
    return {
      key: `pos:${p.product_id}`, posId: p.product_id, name: p.product_name,
      categoryPath: [p.category_name || 'Menu'], prices, rows: [n + 1],
      ...(p.photo ? { photoUrl: p.photo } : {}),
    };
  });
  const seen = new Set<string>();
  const categories = items.filter((i) => !seen.has(i.categoryPath[0]!) && seen.add(i.categoryPath[0]!)).map((i) => ({ path: i.categoryPath }));
  return { adapter: 'poster', lang, stableIds: true, categories, items, issues: [], rowCount: items.length };
}

export const posterAdapter: MenuAdapter<PosterInput> = {
  id: 'poster',
  label: 'Poster POS (coming later)',
  capabilities: { stableIds: true, photos: true, incremental: false },
  async fetch(_input: PosterInput): Promise<MenuSnapshot> {
    throw new Error('poster_not_connected: the Poster API connection is a later phase');
  },
};
