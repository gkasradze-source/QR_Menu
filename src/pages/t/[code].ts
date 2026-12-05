import type { APIRoute } from 'astro';
import { pickLang } from '../../lib/i18n';
import { parseExtraLangs, venueLangs } from '../../lib/langs';

const SCANS_KEPT_DAYS = 400;

/** Printed QR codes point here: count the scan (venue, table, day, language; no IP), then open the menu. */
export const GET: APIRoute = async ({ params, locals, request, redirect }) => {
  const code = (params.code ?? '').toLowerCase();
  if (!/^[a-z2-9]{7}$/.test(code)) return new Response('Not found', { status: 404 });
  const db = locals.runtime.env.DB;
  const row = await db.prepare(
    'SELECT t.id, t.venue_id, t.label, t.deleted_at, v.slug, v.default_lang, v.extra_langs FROM tables t JOIN venues v ON v.id = t.venue_id WHERE t.short_code = ?',
  ).bind(code).first<{ id: string; venue_id: string; label: string; deleted_at: string | null; slug: string; default_lang: string; extra_langs: string }>();
  if (!row) return new Response('Not found', { status: 404 });
  // a code the owner deleted may still be printed on a table: open the menu, but don't count it
  if (row.deleted_at) { const r = redirect(`/${row.slug}`, 302); r.headers.set('Cache-Control', 'no-store'); return r; }
  const lang = pickLang(request.headers.get('accept-language'), row.default_lang as 'ka', venueLangs(parseExtraLangs(row.extra_langs)));
  const day = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10); // Georgia, UTC+4
  locals.runtime.ctx.waitUntil(
    db.prepare('INSERT INTO scan_events (venue_id, table_id, lang, day) VALUES (?, ?, ?, ?)').bind(row.venue_id, row.id, lang, day).run(),
  );
  // about one scan in a hundred also drops this restaurant's scans older than 13 months (the overview reads 28 days)
  if (Math.random() < 0.01) {
    const cutoff = new Date(Date.now() + 4 * 3600_000 - SCANS_KEPT_DAYS * 86_400_000).toISOString().slice(0, 10);
    locals.runtime.ctx.waitUntil(db.prepare('DELETE FROM scan_events WHERE venue_id = ? AND day < ?').bind(row.venue_id, cutoff).run().catch(() => undefined));
  }
  const res = redirect(`/${row.slug}`, 302);
  res.headers.set('Cache-Control', 'no-store');
  return res;
};
