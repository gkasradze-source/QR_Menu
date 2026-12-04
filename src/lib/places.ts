/**
 * Google rating and reviews through the Places API (New).
 *
 * Google's rules this follows (developers.google.com/maps/documentation/places/web-service/policies):
 * - nothing but the place ID is stored: rating, count and reviews are fetched when a guest scrolls to them;
 * - reviews are shown as Google sends them (up to 5, "most relevant" order), with the author's name, photo and
 *   profile link, a link to the review on Google Maps, the Google Maps attribution and a note on the order;
 * - a review Google translated says so.
 * Billing: one Place Details call with reviews is the "Enterprise + Atmosphere" SKU (1,000 free a month), so the
 * owner sets a monthly limit; past it guests get a link to the place on Google instead.
 */
import type { GuestLang } from './langs';

export const PLACES_BASE = 'https://places.googleapis.com';

export interface GReview {
  /** author name, photo and profile */
  a: string; ap: string; au: string;
  /** stars, text, Google's "2 months ago" in the guest's language, link to the review on Google Maps */
  s: number; t: string; w: string; u: string;
  /** 1 when Google translated the text */
  tr?: 1;
}
export interface GPlace { r: number | null; n: number; url: string; reviews: GReview[] }

const https = (s: unknown) => (typeof s === 'string' && /^https:\/\/[^\s"<>]+$/.test(s) && s.length < 2000 ? s : '');

/** Turn Google's Place Details answer into the little the guest page needs (and nothing that could inject markup). */
export function shapePlace(j: unknown): GPlace {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>;
  const reviews = Array.isArray(o.reviews) ? o.reviews : [];
  return {
    r: typeof o.rating === 'number' && o.rating >= 1 && o.rating <= 5 ? Math.round(o.rating * 10) / 10 : null,
    n: typeof o.userRatingCount === 'number' && o.userRatingCount >= 0 ? Math.floor(o.userRatingCount) : 0,
    url: https(o.googleMapsUri),
    reviews: reviews.slice(0, 5).flatMap((x: Record<string, unknown>) => {
      if (!x || typeof x !== 'object') return [];
      const text = (x.text ?? {}) as { text?: unknown; languageCode?: unknown };
      const orig = (x.originalText ?? {}) as { languageCode?: unknown };
      const by = (x.authorAttribution ?? {}) as Record<string, unknown>;
      const s = typeof x.rating === 'number' ? Math.max(1, Math.min(5, Math.round(x.rating))) : 0;
      const t = typeof text.text === 'string' ? text.text.slice(0, 1500) : '';
      const a = typeof by.displayName === 'string' ? by.displayName.slice(0, 80) : '';
      if (!s || !a) return [];
      const r: GReview = { a, ap: https(by.photoUri), au: https(by.uri), s, t, w: typeof x.relativePublishTimeDescription === 'string' ? x.relativePublishTimeDescription.slice(0, 40) : '', u: https(x.googleMapsUri) };
      if (typeof text.languageCode === 'string' && typeof orig.languageCode === 'string' && text.languageCode !== orig.languageCode) r.tr = 1;
      return [r];
    }),
  };
}

/** Google's language code for a guest language (Places has no Georgian reviews UI split; it takes these as is). */
const GLANG: Partial<Record<GuestLang, string>> = { zh: 'zh-CN', he: 'iw' };
export const googleLang = (l: GuestLang) => GLANG[l] ?? l;

export async function placeDetails(key: string, placeId: string, lang: GuestLang, base = PLACES_BASE): Promise<GPlace> {
  const res = await fetch(`${base}/v1/places/${encodeURIComponent(placeId)}?languageCode=${googleLang(lang)}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews' },
  });
  if (!res.ok) throw new Error(`places ${res.status}`);
  return shapePlace(await res.json());
}

/** For the admin: name, address and rating of the chosen place, so the owner can see it's the right one. */
export async function placeSummary(key: string, placeId: string, base = PLACES_BASE): Promise<{ name: string; address: string; r: number | null; n: number; url: string } | null> {
  const res = await fetch(`${base}/v1/places/${encodeURIComponent(placeId)}?languageCode=en`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'displayName,formattedAddress,rating,userRatingCount,googleMapsUri' },
  });
  if (!res.ok) return null;
  const j = (await res.json()) as Record<string, unknown>;
  const p = shapePlace(j);
  const dn = (j.displayName ?? {}) as { text?: unknown };
  return { name: typeof dn.text === 'string' ? dn.text : '', address: typeof j.formattedAddress === 'string' ? j.formattedAddress : '', r: p.r, n: p.n, url: p.url };
}

/** The search words in what the owner pasted: a place ID as is, a Google Maps link's place name, else the text. */
export function placeQuery(raw: string): { placeId?: string; text?: string; url?: string } {
  const s = raw.trim();
  if (!s) return {};
  if (/^ChIJ[A-Za-z0-9_-]{10,}$/.test(s)) return { placeId: s };
  let u: URL | null = null;
  try { u = new URL(s); } catch { /* plain text */ }
  if (!u) return { text: s.slice(0, 200) };
  const pid = u.searchParams.get('query_place_id') ?? u.searchParams.get('place_id') ?? /place_id:([A-Za-z0-9_-]+)/.exec(u.search)?.[1];
  if (pid && /^ChIJ[A-Za-z0-9_-]{10,}$/.test(pid)) return { placeId: pid };
  const m = /\/maps\/place\/([^/@]+)/.exec(u.pathname);
  if (m) return { text: decodeURIComponent(m[1]!.replace(/\+/g, ' ')).slice(0, 200) };
  const q = u.searchParams.get('q') ?? u.searchParams.get('query');
  if (q) return { text: q.slice(0, 200) };
  return { url: u.toString() };
}

export interface PlaceHit { id: string; name: string; address: string }

/**
 * Places matching what the owner typed or pasted (a name and city, or a Google Maps link), for them to pick theirs.
 * Short links (maps.app.goo.gl, g.page) are followed once to the full Google Maps address. Text Search with id, name
 * and address only (Google's "Pro" SKU, 5,000 free a month); only the owner's search calls it.
 */
export async function searchPlaces(key: string, raw: string, base = PLACES_BASE): Promise<PlaceHit[]> {
  let q = placeQuery(raw);
  if (q.url) {
    const host = new URL(q.url).hostname;
    if (!/(^|\.)(goo\.gl|g\.page|google\.[a-z.]{2,6})$/.test(host)) return [];
    const r = await fetch(q.url, { redirect: 'manual' });
    const loc = r.headers.get('location');
    q = loc ? placeQuery(loc) : {};
    if (q.url) return [];
  }
  if (q.placeId) {
    const s = await placeSummary(key, q.placeId, base);
    return s ? [{ id: q.placeId, name: s.name, address: s.address }] : [];
  }
  if (!q.text) return [];
  const res = await fetch(`${base}/v1/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress' },
    body: JSON.stringify({ textQuery: q.text, pageSize: 5 }),
  });
  if (!res.ok) return [];
  const j = (await res.json()) as { places?: { id?: unknown; displayName?: { text?: unknown }; formattedAddress?: unknown }[] };
  return (j.places ?? []).flatMap((p) => {
    const id = typeof p.id === 'string' && /^[A-Za-z0-9_-]{16,300}$/.test(p.id) ? p.id : '';
    const name = typeof p.displayName?.text === 'string' ? p.displayName.text.slice(0, 120) : '';
    return id && name ? [{ id, name, address: typeof p.formattedAddress === 'string' ? p.formattedAddress.slice(0, 200) : '' }] : [];
  }).slice(0, 5);
}

/** Google's "write a review" page for a place: the review link guests who give 4 or 5 stars are sent to. */
export const writeReviewUrl = (placeId: string) => `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;

/** Platform-wide limits on Google calls a month (one Google key serves every restaurant): per venue and in total.
 *  GOOGLE_VENUE_MONTHLY / GOOGLE_TOTAL_MONTHLY override; the total defaults to Google's free 1,000. */
export function googleLimits(env: { GOOGLE_VENUE_MONTHLY?: string; GOOGLE_TOTAL_MONTHLY?: string }): { venue: number; total: number } {
  const n = (v: string | undefined, d: number) => { const x = Number(v); return Number.isInteger(x) && x >= 0 ? x : d; };
  return { venue: n(env.GOOGLE_VENUE_MONTHLY, 500), total: n(env.GOOGLE_TOTAL_MONTHLY, 1000) };
}

/** This month's key for the call counter, in Georgia time (UTC+4). */
export const monthKey = (d = new Date()) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 7);
