import { afterEach, describe, expect, it, vi } from 'vitest';
import { guestCacheKey, MAX_PURGE_CALLS, purgeVenue, venueCacheKeys } from '../../src/lib/http/cache';

const g = globalThis as unknown as { caches?: unknown };
const saved = g.caches;
afterEach(() => { g.caches = saved; vi.restoreAllMocks(); });

function fakeCache(del: (k: string) => Promise<boolean>) {
  const calls: string[] = [];
  g.caches = { default: { delete: (k: string) => { calls.push(k); return del(k); } } };
  return calls;
}

describe('guest page cache purge', () => {
  it('stays under the Workers Free limit of 50 Cache API calls per request', async () => {
    // Regression: purging 13 languages x 6 themes (78 deletes) made every admin save fail with "Not found".
    const calls = fakeCache(async () => true);
    await purgeVenue('https://m.example', 'erdinger-batumi', {});
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.length).toBeLessThanOrEqual(MAX_PURGE_CALLS);
    expect(MAX_PURGE_CALLS).toBeLessThan(50 / 2); // a save may purge twice (save + translation refresh)
  });

  it('purges every key a guest request can be cached under', async () => {
    const keys = new Set(venueCacheKeys('https://m.example', 'v'));
    const langs = [null, 'ka', 'en', 'ru', 'tr', 'he', 'ar', 'uk', 'de', 'fr', 'hy', 'az', 'zh', 'xx'];
    for (const l of langs) {
      for (const al of [null, 'ru-RU,ru;q=0.9', 'de', 'ja']) {
        const u = new URL('https://m.example/v' + (l ? `?lang=${l}` : ''));
        expect(keys.has(guestCacheKey(u, al)!)).toBe(true);
      }
    }
  });

  it('does not cache layout previews; the retired ?theme= no longer skips the cache', () => {
    expect(guestCacheKey(new URL('https://m.example/v?layout=rounds'), null)).toBeNull();
    expect(guestCacheKey(new URL('https://m.example/v?theme=plate&lang=en'), null)).toBe(guestCacheKey(new URL('https://m.example/v?lang=en'), null));
  });

  it('never throws when the cache refuses a delete', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fakeCache(async () => { throw new Error('Too many subrequests.'); });
    await expect(purgeVenue('https://m.example', 'v', {})).resolves.toBeUndefined();
  });

  it('on a custom domain, purges the zone cache in every guest language', async () => {
    fakeCache(async () => true);
    const bodies: string[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => { bodies.push(String(init.body)); return new Response('{}'); });
    await purgeVenue('https://menu.example', 'v', { CF_PURGE_TOKEN: 't', CF_ZONE_ID: 'z' });
    vi.unstubAllGlobals();
    const files = (JSON.parse(bodies[0]!) as { files: string[] }).files;
    expect(files).toContain('https://menu.example/v');
    expect(files).toContain('https://menu.example/v?lang=tr');
    expect(files).toContain('https://menu.example/v?lang=he');
    expect(files.length).toBeLessThanOrEqual(30); // the zone purge API takes 30 files a call
  });
});
