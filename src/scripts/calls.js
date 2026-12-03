/* Waiter calls screen, for the admin page and the staff link: polls the list, rings on a new call, moves calls on. */
(function () {
  'use strict';
  var root = document.getElementById('calls');
  if (!root) return;
  var api = root.getAttribute('data-api');
  var T = window.__callsText || {};
  var t = function (k) { return T[k] || k; };
  var list = document.getElementById('calls-active'), recent = document.getElementById('calls-recent');
  var status = document.getElementById('calls-status'), soundBtn = document.getElementById('calls-sound');
  var known = null, audio = null, wake = null, failures = 0, timer = null;
  var baseTitle = document.title;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  /* one span per piece, so the admin's Russian switch can translate each on its own */
  function parts(tag, cls, pieces) {
    var e = el(tag, cls);
    pieces.forEach(function (p, i) {
      if (i) e.appendChild(document.createTextNode(' · '));
      var s = el('span', null, p.text); if (p.user) s.setAttribute('data-user', ''); e.appendChild(s);
    });
    return e;
  }
  function ago(iso) {
    var m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    return m < 1 ? t('just now') : t('{n} min ago').replace('{n}', m);
  }
  function kindText(k) { return k === 'bill_card' ? t('Bill, by card') : k === 'bill_cash' ? t('Bill, in cash') : t('Waiter'); }

  function ring() {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    if (!audio) return;
    var o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.4, audio.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.6);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.65);
    setTimeout(function () { try { var o2 = audio.createOscillator(); o2.connect(g); o2.frequency.value = 1175; g.gain.setValueAtTime(0.4, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.5); o2.start(); o2.stop(audio.currentTime + 0.55); } catch (e) { /* closed */ } }, 250);
  }

  function act(id, to, btn) {
    btn.disabled = true;
    fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id, status: to }) })
      .then(function () { load(); }, function () { btn.disabled = false; });
  }

  function card(c) {
    var li = el('li', 'call ' + c.status);
    var head = el('div', 'call-head');
    var tb = el('b', 'call-table', c.table); tb.setAttribute('data-user', ''); head.appendChild(tb);
    head.appendChild(el('span', 'call-kind', kindText(c.kind)));
    li.appendChild(head);
    li.appendChild(parts('p', 'call-meta', [{ text: ago(c.createdAt) }].concat(c.status === 'seen' ? [{ text: t('On the way') }] : [])));
    var row = el('div', 'call-actions');
    if (c.status === 'open') {
      var b1 = el('button', 'btn', t('On my way')); b1.type = 'button';
      b1.addEventListener('click', function () { act(c.id, 'seen', b1); });
      row.appendChild(b1);
    }
    var b2 = el('button', 'btn secondary', t('Done')); b2.type = 'button';
    b2.addEventListener('click', function () { act(c.id, 'done', b2); });
    row.appendChild(b2);
    li.appendChild(row);
    return li;
  }

  function render(data) {
    list.textContent = '';
    if (!data.active.length) list.appendChild(el('li', 'calls-empty', t('No calls right now.')));
    data.active.forEach(function (c) { list.appendChild(card(c)); });
    recent.textContent = '';
    data.recent.forEach(function (c) {
      recent.appendChild(parts('li', null, [{ text: c.table, user: true }, { text: kindText(c.kind) }, { text: c.status === 'cancelled' ? t('cancelled by the guest') : t('done') }, { text: ago(c.updatedAt) }]));
    });
    var open = data.active.filter(function (c) { return c.status === 'open'; });
    document.title = (open.length ? '(' + open.length + ') ' : '') + baseTitle;
    var ids = open.map(function (c) { return c.id; });
    if (known && ids.some(function (id) { return known.indexOf(id) < 0; })) ring();
    known = ids;
  }

  function load() {
    fetch(api, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { failures = 0; status.textContent = t('Live. Checks every 5 seconds.'); status.className = 'small muted'; render(d); })
      .catch(function () { failures++; if (failures > 1) { status.textContent = t('Can’t reach the server. Still trying…'); status.className = 'small bad-text'; } });
  }
  function loop() { clearTimeout(timer); load(); timer = setTimeout(loop, document.hidden ? 15000 : 5000); }

  soundBtn.addEventListener('click', function () {
    try { audio = audio || new (window.AudioContext || /** @type {any} */ (window).webkitAudioContext)(); audio.resume(); } catch (e) { audio = null; }
    if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }, function () { /* not allowed */ });
    soundBtn.textContent = t('Sound is on');
    soundBtn.disabled = true;
    ring();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { loop(); if (soundBtn.disabled && navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; }, function () {}); }
  });
  loop();
})();
