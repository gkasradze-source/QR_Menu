/* Shared by the admin pages: resize a photo in the browser to 400 and 800 px WebP and upload it. */
window.qmImage = (function () {
  async function toBitmap(blob) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* fall back */ }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  async function encode(src, width, square) {
    const sw = src.width, sh = src.height;
    let sx = 0, sy = 0, cw = sw, ch = sh;
    if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; cw = ch = s; }
    const w = Math.min(width, cw);
    const h = Math.round(w * ch / cw);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, sx, sy, cw, ch, 0, 0, w, h);
    let out = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82));
    // Safari can't encode WebP; JPEG is the fallback and is served with its own type
    if (!out || out.type !== 'image/webp') out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return out;
  }
  /** Returns { f400, f800 } blobs: 400 px square thumbnail, 800 px wide 4:3-or-original for the sheet. */
  async function variants(blob) {
    const bmp = await toBitmap(blob);
    return { f400: await encode(bmp, 400, true), f800: await encode(bmp, 800, false) };
  }
  async function uploadItemPhoto(itemId, blob, field) {
    const v = await variants(blob);
    const fd = new FormData();
    fd.append(field || 'item', itemId);
    fd.append('f400', v.f400, 'p400');
    fd.append('f800', v.f800, 'p800');
    const r = await fetch('/api/admin/photo', { method: 'POST', body: fd });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'upload_failed');
    return r.json();
  }
  async function fromUrl(url) {
    const r = await fetch('/api/admin/photo-proxy?url=' + encodeURIComponent(url));
    if (!r.ok) throw new Error('fetch_failed');
    return r.blob();
  }
  return { variants, uploadItemPhoto, fromUrl, encode, toBitmap };
})();
