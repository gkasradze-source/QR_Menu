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
  /** `rect` is {sx, sy, cw, ch} in source pixels; without it, a centred square (`square`) or the whole image. */
  async function encode(src, width, square, rect) {
    const sw = src.width, sh = src.height;
    let sx = 0, sy = 0, cw = sw, ch = sh;
    if (rect) { sx = rect.sx; sy = rect.sy; cw = rect.cw; ch = rect.ch; }
    else if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; cw = ch = s; }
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
  async function variants(blob, crop) {
    const bmp = await toBitmap(blob);
    if (!crop) return { f400: await encode(bmp, 400, true), f800: await encode(bmp, 800, false) };
    // the square the owner framed is the thumbnail; the large photo is a 4:3 view around the same centre
    const sq = { sx: crop.x, sy: crop.y, cw: crop.s, ch: crop.s };
    const cw = Math.min(bmp.width, crop.s * 4 / 3), ch = Math.min(bmp.height, cw * 3 / 4);
    const cx = crop.x + crop.s / 2, cy = crop.y + crop.s / 2;
    const wide = { sx: Math.max(0, Math.min(bmp.width - cw, cx - cw / 2)), sy: Math.max(0, Math.min(bmp.height - ch, cy - ch / 2)), cw: cw, ch: ch };
    return { f400: await encode(bmp, 400, true, sq), f800: await encode(bmp, 800, false, wide) };
  }

  /** Lets the owner drag and zoom a square frame over the photo. Resolves {x, y, s} in image pixels, or null. */
  async function cropDialog(blob) {
    const bmp = await toBitmap(blob);
    const W = bmp.width, H = bmp.height;
    const d = document.createElement('dialog');
    d.className = 'crop-dialog';
    d.innerHTML = '<p class="crop-title">Frame the photo</p><p class="crop-hint">Drag to move. Pinch or use the slider to zoom. Guests see the square on tiles.</p>'
      + '<div class="crop-stage"><canvas></canvas><div class="crop-frame" aria-hidden="true"></div></div>'
      + '<label class="crop-zoom">Zoom <input type="range" min="1" max="4" step="0.01" value="1"></label>'
      + '<div class="crop-actions"><button type="button" class="btn secondary" data-a="cancel">Cancel</button><button type="button" class="btn" data-a="ok">Use photo</button></div>';
    document.body.appendChild(d);
    const stage = d.querySelector('.crop-stage'), cv = d.querySelector('canvas'), zoom = d.querySelector('input');
    const size = Math.min(stage.clientWidth || 320, 420);
    const dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = Math.round(size * dpr); cv.style.width = cv.style.height = size + 'px';
    const g = cv.getContext('2d');
    const base = Math.min(W, H); // side of the largest square at zoom 1
    let z = 1, cx = W / 2, cy = H / 2;
    function clamp() { const s = base / z; cx = Math.max(s / 2, Math.min(W - s / 2, cx)); cy = Math.max(s / 2, Math.min(H - s / 2, cy)); }
    function draw() { clamp(); const s = base / z; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(bmp, cx - s / 2, cy - s / 2, s, s, 0, 0, cv.width, cv.height); }
    draw();
    d.showModal();
    const pts = new Map(); let pinch0 = null;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const s = base / z;
      if (pts.size === 1) { cx -= (e.clientX - p.x) * s / size; cy -= (e.clientY - p.y) * s / size; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = Array.from(pts.values()); const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch0) { z = Math.max(1, Math.min(4, pinch0.z * dist / pinch0.d)); zoom.value = String(z); } else pinch0 = { d: dist, z: z };
      }
      draw();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); z = Math.max(1, Math.min(4, z * (e.deltaY < 0 ? 1.08 : 0.92))); zoom.value = String(z); draw(); }, { passive: false });
    zoom.addEventListener('input', () => { z = Number(zoom.value); draw(); });
    return new Promise((resolve) => {
      d.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('[data-a]'); if (!a) return;
        const s = base / z;
        resolve(a.getAttribute('data-a') === 'ok' ? { x: Math.round(cx - s / 2), y: Math.round(cy - s / 2), s: Math.round(s) } : null);
        d.close(); d.remove();
      });
      d.addEventListener('cancel', () => { resolve(null); d.remove(); });
    });
  }

  async function uploadItemPhoto(itemId, blob, field, crop) {
    const v = await variants(blob, crop);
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
  /** The "Add photo" flow on a dish or category page: frame a square, resize, upload, then done(key). */
  function cropAndUpload(input, field, status, done) {
    input.addEventListener('change', async function () {
      const file = input.files && input.files[0];
      if (!file) return;
      const crop = await cropDialog(file);
      input.value = '';
      if (!crop) return;
      status.textContent = 'Resizing and uploading…';
      try {
        const r = await uploadItemPhoto(input.getAttribute('data-' + field), file, field, crop);
        done(r.key);
        status.textContent = 'Photo saved.';
      } catch (e) { status.textContent = 'Upload failed (' + e.message + '). Try a JPEG or PNG under 20 MB.'; }
    });
  }
  /** A wide picture (front page, pattern), never cropped: 800 and 1600 px wide. Returns the stored key. */
  async function uploadWidePhoto(file) {
    const bmp = await toBitmap(file);
    if (!bmp.width) throw new Error('This image could not be read');
    const fd = new FormData();
    fd.append('f800', await encode(bmp, 800, false), 'p800');
    fd.append('f1600', await encode(bmp, 1600, false), 'p1600');
    const r = await fetch('/api/admin/home-photo', { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'failed');
    return j.key;
  }
  return { variants, uploadItemPhoto, fromUrl, encode, toBitmap, cropDialog, cropAndUpload, uploadWidePhoto };
})();
