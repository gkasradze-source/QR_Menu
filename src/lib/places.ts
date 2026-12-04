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

/**
 * Find the place ID for what the owner typed or pasted. Short links (maps.app.goo.gl, g.page) are followed once
 * to the full Google Maps address. Text Search with only the place ID is Google's free "IDs Only" call.
 */
export async function findPlaceId(key: string, raw: string, base = PLACES_BASE): Promise<string | null> {
  let q = placeQuery(raw);
  if (q.url) {
    const host = new URL(q.url).hostname;
    if (!/(^|\.)(goo\.gl|g\.page|google\.[a-z.]{2,6})$/.test(host)) return null;
    const r = await fetch(q.url, { redirect: 'manual' });
    const loc = r.headers.get('location');
    q = loc ? placeQuery(loc) : {};
    if (q.url) return null;
  }
  if (q.placeId) return q.placeId;
  if (!q.text) return null;
  const res = await fetch(`${base}/v1/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' },
    body: JSON.stringify({ textQuery: q.text, pageSize: 1 }),
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { places?: { id?: unknown }[] };
  const id = j.places?.[0]?.id;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{16,300}$/.test(id) ? id : null;
}

/** This month's key for the call counter, in Georgia time (UTC+4). */
export const monthKey = (d = new Date()) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 7);
