import { describe, expect, it } from 'vitest';
import { parseQrDesign, qrInk, qrSvgStyled } from '../../src/lib/qr';

describe('QR design', () => {
  it('fills defaults and drops junk', () => {
    const d = parseQrDesign('{"color":"pink","dots":"round","layout":"tent","cta":{"en":"  Menu  "}}');
    expect(d).toMatchObject({ color: 'accent', dots: 'round', layout: 'tent', logo: true });
    expect(d.cta.en).toBe('Menu');
    expect(d.cta.ka).not.toBe('');
    expect(parseQrDesign('not json').layout).toBe('card');
  });
  it('uses the accent only when it is dark enough to scan', () => {
    const d = parseQrDesign('{}');
    expect(qrInk(d, '#0b3d91')).toBe('#0b3d91');
    expect(qrInk(d, '#f5d76e')).toBe('#111111');
    expect(qrInk({ ...d, color: 'black' }, '#0b3d91')).toBe('#111111');
  });
  it('leaves a hole for the logo and draws it', () => {
    const svg = qrSvgStyled('https://x.test/t/abcdefg', { color: '#111', dots: 'round', logoHref: '/media/l/a.webp', label: 'T "1"' });
    expect(svg).toContain('<image href="/media/l/a.webp"');
    expect(svg).toContain('aria-label="T &quot;1&quot;"');
    expect(svg).toContain('<circle');
  });
});
