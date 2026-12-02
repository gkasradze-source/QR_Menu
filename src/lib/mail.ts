/**
 * Outgoing email through Resend's HTTP API (free tier: 3,000 emails a month, works from Workers with fetch).
 * Needs the RESEND_API_KEY secret; MAIL_FROM sets the sender (it must be on a domain verified in Resend).
 * Without a key, email is off and the sign-in page points people to an owner instead.
 * MAIL_OUTBOX=r2 is for local end-to-end tests only: the message is written to R2 instead of being sent.
 */
import type { Blobs } from './db/types';

export interface MailEnv { RESEND_API_KEY?: string | undefined; MAIL_FROM?: string | undefined; MAIL_OUTBOX?: string | undefined; MEDIA?: Blobs }
export interface Mail { to: string; subject: string; text: string; html: string }

export const DEFAULT_FROM = 'QR menu <onboarding@resend.dev>';
export const OUTBOX_KEY = 'outbox/latest.json';

export function mailEnabled(env: MailEnv): boolean {
  return !!env.RESEND_API_KEY || (env.MAIL_OUTBOX === 'r2' && !!env.MEDIA);
}

export async function sendMail(env: MailEnv, m: Mail, fetcher: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: string }> {
  if (env.RESEND_API_KEY) {
    const r = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM || DEFAULT_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    });
    if (r.ok) return { ok: true };
    // Resend's error text explains what to fix (unverified domain, bad key); it never contains the key.
    const detail = (await r.text().catch(() => '')).slice(0, 300);
    console.error('mail_failed', r.status, detail);
    return { ok: false, error: `resend_${r.status}` };
  }
  if (env.MAIL_OUTBOX === 'r2' && env.MEDIA) {
    await env.MEDIA.put(OUTBOX_KEY, JSON.stringify(m), { httpMetadata: { contentType: 'application/json' } });
    return { ok: true };
  }
  return { ok: false, error: 'mail_off' };
}
