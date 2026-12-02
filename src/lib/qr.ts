import qrcode from 'qrcode-generator';

/** A crisp, scalable QR code as an inline SVG string. */
export function qrSvg(text: string, label: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace('<svg ', `<svg role="img" aria-label="${label.replace(/"/g, '&quot;')}" `);
}
