import { sourceHash } from './hash';
import { LANGS, type Lang } from './db/menu';
import { parseExtraLangs, venueLangs } from './langs';
import type { Db, Stmt } from './db/types';

/** Machine translation of dish and category names with Claude Haiku.
 *  A machine translation is stored with `reviewed = 2`: guests see it, the admin marks it "auto", and an owner's
 *  save turns it into a reviewed one (1). A translation a person reviewed against the current text is never replaced. */

export const MT_MODEL = 'claude-haiku-5-5';
export const MACHINE = 2;
/** Texts per call: fewer when there are many languages, so one answer stays well under max_tokens. */
const batchSize = (langs: number) => Math.max(5, Math.min(40, Math.floor(120 / Math.max(1, langs))));

const LANG_NAMES: Record<string, string> = { ka: 'Georgian', en: 'English', ru: 'Russian', tr: 'Turkish', he: 'Hebrew', ar: 'Arabic', de: 'German', uk: 'Ukrainian', hy: 'Armenian', az: 'Azerbaijani', fr: 'French', pl: 'Polish', zh: 'Chinese (Simplified)', fa: 'Persian' };

const SYSTEM = `You translate restaurant menus in Georgia (the country) for guests reading on their phones.
Return one entry per input id, with the name and description in every requested language.
- Georgian and regional dish names (khinkali, khachapuri, mtsvadi, pkhali, lobio, chakapuli, ojakhuri, churchkhela, tklapi, kharcho, chashushuli, badrijani, elarji, gebzhalia, shkmeruli, chkmeruli, satsivi, kubdari, mchadi) are names, not descriptions: transliterate them in the target script instead of translating their meaning. Where a short gloss helps a foreigner, put it in the description, never in the name.
- Brand names (beers, wines, spirits, sodas) stay as they are in Latin letters; translate only the words around them, such as glass or bottle.
- Keep numbers, sizes and units as written (0.5 L, 330 ml, 400 g), converting only the unit word into the target language.
- Keep names short, like a menu; use the target language's normal capitalisation. Do not add words that are not in the source.
- An empty source description gives an empty description.`;

export interface MtSource { id: string; name: string; description: string }
export type MtResult = Record<string, Record<string, { name: string; description: string }>>;

function schemaFor(langs: string[]) {
  const pair = { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' } }, required: ['name', 'description'], additionalProperties: false };
  return {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, ...Object.fromEntries(langs.map((l) => [l, pair])) },
          required: ['id', ...langs],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  };
}

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const RETRIES = 2;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface MtResponse { stop_reason?: string | null; content?: { type: string; text?: string }[] }

/** POST /v1/messages over plain fetch: the official SDK added about 1.5 MB to the Worker for this one call.
 *  Retries rate limits, overloads and server errors twice (honouring retry-after), as the SDK did. */
async function callClaude(apiKey: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<MtResponse> {
  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await fetchImpl(API_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': API_VERSION },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      if (attempt >= RETRIES) throw e;
    }
    if (res?.ok) return (await res.json()) as MtResponse;
    const retryable = !res || res.status === 408 || res.status === 409 || res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= RETRIES) throw new Error(`mt_http_${res?.status ?? 'network'}`);
    const after = Number(res?.headers.get('retry-after'));
    await sleep(after > 0 && after <= 60 ? after * 1000 : 500 * 2 ** attempt);
  }
}

/** One call to Claude for a batch of texts. `fetchImpl` lets tests answer without the network. */
export async function translateBatch(apiKey: string, src: string, targets: string[], texts: MtSource[], fetchImpl?: typeof fetch): Promise<MtResult> {
  if (!texts.length || !targets.length) return {};
  const response = await callClaude(apiKey, {
    model: MT_MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaFor(targets) } },
    messages: [{
      role: 'user',
      content: `Source language: ${LANG_NAMES[src] ?? src}. Translate into: ${targets.map((l) => `${l} (${LANG_NAMES[l] ?? l})`).join(', ')}.\n\n${JSON.stringify(texts.map((t) => ({ id: t.id, name: t.name, description: t.description })))}`,
    }],
  }, fetchImpl);
  if (response.stop_reason !== 'end_turn') throw new Error(`mt_${response.stop_reason ?? 'failed'}`);
  const text = response.content?.find((b) => b.type === 'text');
  if (!text?.text) throw new Error('mt_empty');
  const parsed = JSON.parse(text.text) as { items: ({ id: string } & Record<string, { name: string; description: string }>)[] };
  const out: MtResult = {};
  const wanted = new Set(texts.map((t) => t.id));
  for (const row of parsed.items ?? []) {
    if (!wanted.has(row.id)) continue;
    out[row.id] = {};
    for (const l of targets) {
      const v = row[l];
      if (v && typeof v.name === 'string' && v.name.trim()) out[row.id]![l] = { name: v.name.trim().slice(0, 120), description: (v.description ?? '').trim().slice(0, 600) };
    }
  }
  return out;
}

interface TrRow { id: string; lang: string; name: string; name_override: string | null; description: string; source_hash: string; reviewed: number }
interface Job { kind: 'item' | 'category'; id: string; text: MtSource; hash: string; langs: string[] }

/** What needs a machine translation: texts whose translation is missing, or out of date and not one a person
 *  reviewed against the current text. `only` limits it to some items or categories. */
export async function pendingTranslations(db: Db, venueId: string, only?: { items?: string[]; categories?: string[] }): Promise<{ src: Lang; jobs: Job[] }> {
  const v = await db.prepare('SELECT default_lang, extra_langs FROM venues WHERE id = ?').bind(venueId).first<{ default_lang: string; extra_langs: string }>();
  const src = ((LANGS as readonly string[]).includes(v?.default_lang ?? '') ? v!.default_lang : 'ka') as Lang;
  const targets = venueLangs(parseExtraLangs(v?.extra_langs)).filter((l) => l !== src);
  const jobs: Job[] = [];
  const scan = async (kind: Job['kind'], rows: TrRow[], ids: string[] | undefined) => {
    const by = new Map<string, TrRow[]>();
    for (const r of rows) by.set(r.id, [...(by.get(r.id) ?? []), r]);
    for (const [id, rs] of by) {
      if (ids && !ids.includes(id)) continue;
      const s = rs.find((r) => r.lang === src);
      const name = s ? (s.name_override || s.name).trim() : '';
      if (!name) continue;
      const description = (s?.description ?? '').trim();
      const hash = await sourceHash(name, description);
      const langs = targets.filter((l) => {
        const r = rs.find((x) => x.lang === l);
        return !r || !r.name || r.source_hash !== hash || r.reviewed === 0;
      });
      if (langs.length) jobs.push({ kind, id, text: { id: `${kind[0]}:${id}`, name, description }, hash, langs });
    }
  };
  const [items, cats] = await Promise.all([
    only && !only.items?.length ? { results: [] as TrRow[] } : db.prepare(`SELECT t.item_id AS id, t.lang, t.name, t.name_override, t.description, t.source_hash, t.reviewed
      FROM item_translations t JOIN items i ON i.id = t.item_id WHERE t.venue_id = ? AND i.is_archived = 0`).bind(venueId).all<TrRow>(),
    only && !only.categories?.length ? { results: [] as TrRow[] } : db.prepare(`SELECT category_id AS id, lang, name, name_override, description, source_hash, reviewed
      FROM category_translations WHERE venue_id = ?`).bind(venueId).all<TrRow>(),
  ]);
  await scan('item', items.results, only?.items);
  await scan('category', cats.results, only?.categories);
  return { src, jobs };
}

export interface MtEnv { ANTHROPIC_API_KEY?: string | undefined }
export const mtEnabled = (env: MtEnv) => !!env.ANTHROPIC_API_KEY;

/** Translates what is pending and stores it. Returns how many texts got translations. Never throws for a
 *  failed batch: what failed stays pending, and the next save or the Translate button tries again. */
export async function machineTranslate(db: Db, env: MtEnv, venueId: string, only?: { items?: string[]; categories?: string[] }, opts: { maxBatches?: number; fetchImpl?: typeof fetch } = {}): Promise<{ done: number; failed: number; left: number }> {
  if (!env.ANTHROPIC_API_KEY) return { done: 0, failed: 0, left: 0 };
  const { src, jobs } = await pendingTranslations(db, venueId, only);
  const BATCH = batchSize(Math.max(0, ...jobs.map((j) => j.langs.length)));
  const maxBatches = opts.maxBatches ?? 10;
  let done = 0, failed = 0, batches = 0;
  for (let i = 0; i < jobs.length && batches < maxBatches; i += BATCH, batches++) {
    const chunk = jobs.slice(i, i + BATCH);
    const langs = [...new Set(chunk.flatMap((j) => j.langs))];
    let res: MtResult;
    try { res = await translateBatch(env.ANTHROPIC_API_KEY, src, langs, chunk.map((j) => j.text), opts.fetchImpl); }
    catch (e) { console.warn('machine translation failed', (e as Error).message); failed += chunk.length; continue; }
    const stmts: Stmt[] = [];
    for (const j of chunk) {
      const got = res[j.text.id];
      if (!got) { failed++; continue; }
      const table = j.kind === 'item' ? 'item_translations' : 'category_translations';
      const key = j.kind === 'item' ? 'item_id' : 'category_id';
      for (const l of j.langs) {
        const t = got[l];
        if (!t) continue;
        // a person's review of the current text wins over a translation that raced it
        stmts.push(db.prepare(`INSERT INTO ${table} (${key}, venue_id, lang, name, description, source_hash, reviewed) VALUES (?, ?, ?, ?, ?, ?, ${MACHINE})
          ON CONFLICT(${key}, lang) DO UPDATE SET name = excluded.name, description = excluded.description, source_hash = excluded.source_hash, reviewed = ${MACHINE}
          WHERE NOT (${table}.reviewed = 1 AND ${table}.source_hash = excluded.source_hash)`).bind(j.id, venueId, l, t.name, t.description, j.hash));
      }
      done++;
    }
    if (stmts.length) await db.batch(stmts);
  }
  return { done, failed, left: Math.max(0, jobs.length - batches * BATCH) };
}
