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
  /** Optional secret: enables emailed forgot-password links (Resend). */
  RESEND_API_KEY?: string;
  /** Optional sender, e.g. "Menu <menu@your-domain.ge>"; the domain must be verified in Resend. */
  MAIL_FROM?: string;
  /** Optional secret: machine translation of dish and category names with Claude. */
  ANTHROPIC_API_KEY?: string;
  /** Optional secret: Google rating and reviews on the menu (Places API (New) key). */
  GOOGLE_PLACES_API_KEY?: string;
  /** Optional: Google calls a month per restaurant (default 500) and for all restaurants together (default 1000). */
  GOOGLE_VENUE_MONTHLY?: string;
  GOOGLE_TOTAL_MONTHLY?: string;
  /** Optional: the support WhatsApp number shown on /help, e.g. +995 555 12 34 56. */
  SUPPORT_PHONE?: string;
  /** Local tests only: a stand-in for https://places.googleapis.com. */
  PLACES_API_BASE?: string;
  /** Local e2e only: "r2" writes email to R2 instead of sending it. */
  MAIL_OUTBOX?: string;
}

declare namespace App {
  interface Locals extends Runtime {
    user?: { id: string; email: string; name: string };
    venueId?: string;
    role?: 'owner' | 'editor';
    adminLang?: 'en' | 'ru' | 'ka';
    /** runs the platform: may open the control room and any restaurant's admin */
    platform?: boolean;
    /** a platform user inside another restaurant's admin, helping them */
    support?: boolean;
  }
}
