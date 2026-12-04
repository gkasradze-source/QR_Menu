import type { APIRoute } from 'astro';
import { zipSync, strToU8 } from 'fflate';
import { ctx } from '../../lib/http/admin';
import { getVenue } from '../../lib/db/admin';
import { parseQrDesign, qrInk, qrSvgStyled } from '../../lib/qr';
import { lookAccent, parseHome } from '../../lib/home';

/** Standalone SVG files of the table codes in the venue's QR design (logo embedded), one or all in a zip. */
export const GET: APIRoute = async ({ locals, url }) => {
  const { db, media, venueId } = ctx(locals);
  const venue = await getVenue(db, venueId);
  const row = await db.prepare('SELECT qr_json, home_json FROM venues WHERE id = ?').bind(venueId).first<{ qr_json: string; home_json: string }>();
  const design = parseQrDesign(row?.qr_json);
  const base = locals.runtime.env.PUBLIC_BASE_URL || url.origin;
  let logo: string | null = null;
  if (design.logo && venue.theme.logoKey) {
    const obj = await media.get(venue.theme.logoKey);
    if (obj) {
      const bytes = new Uint8Array(await obj.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      logo = `data:${obj.httpMetadata?.contentType ?? 'image/webp'};base64,${btoa(bin)}`;
    }
  }
  // the same colour as the print page: the accent chosen under Look, else the look's own
  const ink = qrInk(design, lookAccent(parseHome(row?.home_json)));
  const svg = (t: { short_code: string; label: string }) => `<?xml version="1.0" encoding="UTF-8"?>\n`
    + qrSvgStyled(`${base}/t/${t.short_code}`, { color: ink, dots: design.dots, logoHref: logo, label: `QR code for ${t.label || venue.name}`, size: 1024 });
  const slug = (s: string) => (s || 'whole-venue').toLowerCase().replace(/[^a-z0-9ა-ჿ]+/g, '-').replace(/^-|-$/g, '') || 'code';
  const rows = (await db.prepare('SELECT id, label, short_code FROM tables WHERE venue_id = ? AND deleted_at IS NULL ORDER BY label = \'\' DESC, created_at, label')
    .bind(venueId).all<{ id: string; label: string; short_code: string }>()).results;
  if (url.searchParams.has('all')) {
    const files: Record<string, Uint8Array> = {};
    for (const t of rows) files[`qr-${slug(t.label)}-${t.short_code}.svg`] = strToU8(svg(t));
    return new Response(zipSync(files) as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="qr-codes-${venue.slug}.zip"`, 'Cache-Control': 'no-store' } });
  }
  const t = rows.find((r) => r.id === url.searchParams.get('id'));
  if (!t) return new Response('Not found', { status: 404 });
  return new Response(svg(t), { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Disposition': `attachment; filename="qr-${slug(t.label)}.svg"`, 'Cache-Control': 'no-store' } });
};
