/// <reference types="astro/client" />

type Runtime = import('@astrojs/cloudflare').Runtime<Env>;

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS: Fetcher;
  PUBLIC_BASE_URL?: string;
  /** Optional: zone-scoped token + zone id to purge guest pages on publish when served from a custom domain. */
  CF_PURGE_TOKEN?: string;
  CF_ZONE_ID?: string;
}

declare namespace App {
  interface Locals extends Runtime {
    user?: { id: string; email: string; name: string };
    venueId?: string;
    role?: 'owner' | 'editor';
  }
}
