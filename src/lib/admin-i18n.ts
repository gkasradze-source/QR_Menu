/**
 * The admin panel in English or Russian. Pages are written in English; for a Russian session the middleware
 * translates the finished HTML (text and a few attributes) with the RU dictionary, and the page's own scripts
 * are translated in the browser by scripts/admin-i18n.js with the same dictionary. A key may hold {name}
 * placeholders ("Yes, delete {table}"); the captured value is itself translated when the dictionary knows it.
 */
import { RU } from './admin-ru';
import { KA } from './admin-ka';

export type AdminLang = 'en' | 'ru' | 'ka';
export const ADMIN_LANGS: { id: AdminLang; short: string; name: string }[] = [
  { id: 'ka', short: 'ქა', name: 'ქართული' }, { id: 'en', short: 'EN', name: 'English' }, { id: 'ru', short: 'RU', name: 'Русский' },
];
export const ADMIN_LANG_COOKIE = 'qm_alang';

export function adminLangOf(cookie: string | undefined, acceptLanguage: string | null): AdminLang {
  if (cookie === 'ru' || cookie === 'en' || cookie === 'ka') return cookie;
  // first language the browser names, of the two we have
  for (const part of (acceptLanguage ?? '').split(',')) {
    const l = part.trim().slice(0, 2).toLowerCase();
    if (l === 'ru' || l === 'en' || l === 'ka') return l;
  }
  return 'en';
}

interface Pat { re: RegExp; out: string; names: string[]; rank: number; lead: string; must: string }
interface Compiled { exact: Map<string, string>; byLead: Map<string, Pat[]>; wild: Pat[] }
/** Patterns are bucketed by their first three literal characters, and each is tried only when its longest literal
 *  piece is in the text, so a text runs few regexes (a whole admin page used to try ~80 patterns on each of ~5,000
 *  texts: 20+ ms per page). */
const LEAD = 3;
export function compile(dict: Record<string, string>): Compiled {
  const exact = new Map<string, string>();
  const pats: Pat[] = [];
  for (const [k, v] of Object.entries(dict)) {
    if (!/\{\w+\}/.test(k)) { exact.set(k, v); continue; }
    const names: string[] = [];
    const src = k.split(/(\{\w+\})/).map((p) => {
      const m = /^\{(\w+)\}$/.exec(p);
      if (m) { names.push(m[1]!); return '([\\s\\S]+?)'; }
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    pats.push({ re: new RegExp(`^${src}$`), out: v, names, rank: 0, lead: k.split('{')[0]!, must: k.split(/\{\w+\}/).reduce((a, b) => (b.length > a.length ? b : a), '') });
  }
  // longer, more specific keys first
  pats.sort((a, b) => b.re.source.length - a.re.source.length);
  const byLead = new Map<string, Pat[]>();
  const wild: Pat[] = [];
  pats.forEach((p, i) => {
    p.rank = i;
    const lead = p.lead;
    if (lead.length < LEAD) { wild.push(p); return; }
    const key = lead.slice(0, LEAD);
    byLead.set(key, [...(byLead.get(key) ?? []), p]);
  });
  return { exact, byLead, wild };
}

const MEMO_MAX = 20_000;
export function translator(dict: Record<string, string>) {
  const { exact, byLead, wild } = compile(dict);
  // the same texts come back on every page and every request (buttons, labels): remember the answers
  const memo = new Map<string, string>();
  const tr = (s: string, depth = 0): string => {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
    const core = m[2]!.replace(/\s+/g, ' ');
    if (!/[A-Za-z]/.test(core)) return s;
    let hit = exact.get(core);
    if (hit === undefined && depth < 3) {
      const cands = byLead.get(core.slice(0, LEAD));
      const list = cands ? (wild.length ? [...cands, ...wild].sort((a, b) => a.rank - b.rank) : cands) : wild;
      for (const p of list) {
        // a cheap test first: the pattern's longest literal piece must be in the text
        if (!core.includes(p.must)) continue;
        const r = p.re.exec(core);
        if (!r) continue;
        // a captured value may itself be UI text ("12 ₾ · sold out", "no size"): translate it too
        hit = p.out.replace(/\{(\w+)\}/g, (_, n: string) => tr(r[p.names.indexOf(n) + 1] ?? '', depth + 1));
        break;
      }
    }
    return hit === undefined ? s : m[1] + hit + m[3];
  };
  return (s: string) => {
    const got = memo.get(s);
    if (got !== undefined) return got;
    const out = tr(s);
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(s, out);
    return out;
  };
}

const ru = translator(RU);
export const trRu = ru;
export const trKa = translator(KA);

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (e, n: string) =>
  n[0] !== '#' ? NAMED[n] ?? e : ((c) => (c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : e))(n[1] === 'x' || n[1] === 'X' ? parseInt(n.slice(2), 16) : Number(n.slice(1))));
const encText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encAttr = (s: string) => encText(s).replace(/"/g, '&quot;');
const ATTRS = /(\s(?:placeholder|aria-label|title|alt|label|data-tr)=")([^"]*)(")/g;

const VOID = /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i;
/**
 * Translates the text and the visible attributes of an HTML page; scripts, styles and textareas are left alone,
 * and so is anything inside an element marked data-nt (the restaurant's own text, guest-language words).
 */
export function translateHtml(html: string, tr: (s: string) => string = ru): string {
  let nt = 0; // depth inside a data-nt element
  return html.split(/(<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<textarea\b[\s\S]*?<\/textarea>|<[^>]+>)/i).map((part) => {
    if (!part) return part;
    if (part.startsWith('<')) {
      if (/^<(script|style|textarea|!--)/i.test(part)) return part;
      if (/^<html\b/i.test(part)) return part.replace(/\slang="en"/, tr === trKa ? ' lang="ka"' : ' lang="ru"');
      const closing = part.startsWith('</');
      const opens = !closing && !VOID.test(part) && !part.endsWith('/>');
      if (nt > 0) { if (closing) nt--; else if (opens) nt++; return part; }
      if (/\sdata-nt[\s=>]/.test(part)) { if (opens) nt = 1; return part; }
      return part.replace(ATTRS, (all, a: string, v: string, z: string) => { const d = decode(v); const t = tr(d); return t === d ? all : a + encAttr(t) + z; });
    }
    if (nt > 0) return part;
    const d = decode(part);
    const t = tr(d);
    return t === d ? part : encText(t);
  }).join('');
}
