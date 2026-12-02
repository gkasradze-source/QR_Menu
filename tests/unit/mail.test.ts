import { describe, expect, it } from 'vitest';
import { DEFAULT_FROM, mailEnabled, sendMail } from '../../src/lib/mail';

const mail = { to: 'a@x.test', subject: 'S', text: 'T', html: '<p>H</p>' };

describe('mail through Resend', () => {
  it('is off without a key', async () => {
    expect(mailEnabled({})).toBe(false);
    expect(await sendMail({}, mail)).toEqual({ ok: false, error: 'mail_off' });
  });

  it('posts to Resend with the key, the sender and the message', async () => {
    const calls: [string, RequestInit][] = [];
    const f = (async (u: string, i: RequestInit) => { calls.push([u, i]); return new Response('{"id":"1"}', { status: 200 }); }) as unknown as typeof fetch;
    expect(mailEnabled({ RESEND_API_KEY: 're_x' })).toBe(true);
    expect(await sendMail({ RESEND_API_KEY: 're_x' }, mail, f)).toEqual({ ok: true });
    expect(calls[0]![0]).toBe('https://api.resend.com/emails');
    expect((calls[0]![1].headers as Record<string, string>).Authorization).toBe('Bearer re_x');
    expect(JSON.parse(String(calls[0]![1].body))).toEqual({ from: DEFAULT_FROM, to: ['a@x.test'], subject: 'S', text: 'T', html: '<p>H</p>' });
    await sendMail({ RESEND_API_KEY: 're_x', MAIL_FROM: 'Menu <m@r.ge>' }, mail, f);
    expect(JSON.parse(String(calls[1]![1].body)).from).toBe('Menu <m@r.ge>');
  });

  it('reports a refused send without throwing', async () => {
    const f = (async () => new Response('domain not verified', { status: 403 })) as unknown as typeof fetch;
    const orig = console.error; console.error = () => {};
    try { expect(await sendMail({ RESEND_API_KEY: 're_x' }, mail, f)).toEqual({ ok: false, error: 'resend_403' }); } finally { console.error = orig; }
  });
});
