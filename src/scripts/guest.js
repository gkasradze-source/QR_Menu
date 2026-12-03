/* Guest menu: routing, sheets, language switch, search, scroll-spy. No framework, no tracking. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('d').textContent);
  var LANGS = D.langs;
  var lang = D.lang;
  var doc = document.documentElement;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var tx = function (v) { return v == null ? '' : typeof v === 'string' ? v : v[LANGS.indexOf(lang)] || v[0]; };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };

  function fmt(minor) {
    var whole = Math.trunc(minor / 100), frac = Math.abs(minor % 100);
    var w = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    if (whole < 0) w = '-' + w;
    var s = frac === 0 ? w : w + '.' + String(frac).padStart(2, '0');
    return D.cur === 'GEL' ? s + ' ₾' : s + ' ' + D.cur;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- views and routing ---------- */
  var views = {};
  $$('[data-view]').forEach(function (v) { views[v.getAttribute('data-view')] = v; });
  var bar = $('#bar');
  var current = { view: 'home', cat: null, overlay: null };
  var scrollMemo = {};
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function parse(hash) {
    var h = (hash || '').replace(/^#\/?/, '');
    var overlay = null, m;
    if ((m = /(?:^|\/)i\/([^/]+)$/.exec(h))) { overlay = { item: decodeURIComponent(m[1]) }; h = h.slice(0, m.index); }
    else if ((m = /(?:^|\/)info$/.exec(h))) { overlay = { info: true }; h = h.slice(0, m.index); }
    var parts = h.split('/').filter(Boolean);
    if (parts[0] === 's' && parts[1] && views['s:' + parts[1]]) return { view: 's:' + parts[1], cat: parts[2] || null, overlay: overlay, base: h };
    if (parts[0] === 'q') return { view: 'search', cat: null, overlay: overlay, base: 'q' };
    return { view: 'home', cat: null, overlay: overlay, base: '' };
  }
  function hashOf(base, overlay) {
    var h = base ? '#/' + base : '#/';
    if (overlay && overlay.item) h += (base ? '/' : '') + 'i/' + encodeURIComponent(overlay.item);
    else if (overlay && overlay.info) h += (base ? '/' : '') + 'info';
    return h === '#/' ? location.pathname + location.search : h;
  }
  var pushedOverlay = false;
  function go(hash, replace) {
    pushedOverlay = !!(parse(hash.charAt(0) === '#' ? hash : '').overlay && !replace);
    var target = hash.charAt(0) === '#' ? hash : (hash || location.pathname + location.search);
    if (replace) history.replaceState(history.state, '', target); else history.pushState(null, '', target);
    render();
  }

  function render() {
    var r = parse(location.hash);
    var changedView = r.view !== current.view;
    var changedCat = r.cat !== current.cat;
    if (changedView) {
      scrollMemo[current.view] = window.scrollY;
      Object.keys(views).forEach(function (k) { views[k].hidden = !(k === r.view || (r.view === 'search' && k === 'home')); });
      doc.classList.toggle('searching', r.view === 'search');
      if (r.view !== 'home') doc.classList.remove('hero-visible');
      if (r.view === 'search') runSearch();
    }
    if (changedView || changedCat) {
      if (r.view.indexOf('s:') === 0) {
        var g = r.cat && document.getElementById('g-' + r.cat);
        if (g) scrollToEl(g); else if (changedView) window.scrollTo(0, 0);
        if (changedView) {
          var sc = $('.sec-chip[aria-current=true]', views[r.view]);
          if (sc) sc.parentNode.scrollLeft = sc.offsetLeft - 16;
        }
      } else if (changedView) {
        window.scrollTo(0, r.view === 'home' ? scrollMemo.home || 0 : 0);
      }
    }
    current.view = r.view; current.cat = r.cat; current.base = r.base;
    var ov = r.overlay;
    var same = (ov && current.overlay && ov.item === current.overlay.item && !!ov.info === !!current.overlay.info);
    if (!same) {
      closeSheets(!!ov);
      if (ov && ov.item && D.items[ov.item]) openItem(ov.item);
      else if (ov && ov.info && $('#info')) openInfo();
      current.overlay = ov && (D.items[ov.item] || ov.info) ? ov : null;
    }
    spy(changedView || changedCat);
  }
  function stickyOffset() {
    var lb = current.view.indexOf('s:') === 0 && views[current.view] ? $('.list-bar', views[current.view]) : null;
    return bar.offsetHeight + (lb ? lb.offsetHeight : 0);
  }
  function scrollToEl(node) {
    var lb = $('.list-bar', node.closest('.view'));
    var y = node.getBoundingClientRect().top + window.scrollY - bar.offsetHeight - (lb ? lb.offsetHeight : 0) + 1;
    window.scrollTo(0, Math.max(0, y));
  }
  window.addEventListener('popstate', function () { pushedOverlay = false; render(); });
  window.addEventListener('hashchange', render);

  document.addEventListener('click', function (e) {
    var t = e.target.closest('a,button');
    if (!t) {
      if (e.target.id === 'scrim') closeOverlay();
      return;
    }
    if (t.matches('a[href^="#/"]')) {
      e.preventDefault();
      var r = parse(t.getAttribute('href'));
      if (r.view === current.view && r.cat === current.cat && r.cat) { scrollToEl(document.getElementById('g-' + r.cat)); return; }
      go(t.getAttribute('href'), false);
      return;
    }
    var goTo = t.getAttribute('data-go');
    if (goTo === 'home') { if ($('#q').value) $('#q').value = ''; go('', current.view === 'home'); return; }
    if (goTo === 'search-focus') { go('', false); var q = $('#q'); q.focus(); q.scrollIntoView({ block: 'center' }); return; }
    if (t.hasAttribute('data-item')) { go(hashOf(current.base, { item: t.getAttribute('data-item') }), false); return; }
    if (t.id === 'info-btn') { go(hashOf(current.base, { info: true }), false); return; }
    if (t.hasAttribute('data-close')) { closeOverlay(); return; }
    if (t.id === 'lang-btn') { toggleLangMenu(); return; }
    if (t.hasAttribute('data-lang')) { setLang(t.getAttribute('data-lang'), true); toggleLangMenu(false); $('#lang-btn').focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-copy')) { copy(t); return; }
  });

  /* ---------- the venue name once ---------- */
  var hero = document.getElementById('venue-title');
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      doc.classList.toggle('hero-visible', es[0].isIntersecting && current.view === 'home');
    }, { rootMargin: '-56px 0px 0px 0px' }).observe(hero);
  }

  /* ---------- sheets ---------- */
  var opener = null;
  var scrim = $('#scrim');
  var main = $('#main');
  var foot = $('.foot');
  var lockY = null; // the page stays put under an open sheet
  function showSheet(sheet) {
    if (!opener) opener = document.activeElement;
    if (lockY === null) lockY = window.scrollY;
    scrim.hidden = false;
    sheet.hidden = false;
    sheet.scrollTop = 0;
    document.body.classList.add('locked');
    main.inert = true; foot.inert = true;
    sheet.focus({ preventScroll: true });
  }
  function closeSheets(keepOpener) {
    var was = false;
    $$('.sheet').forEach(function (s) { if (!s.hidden) was = true; s.hidden = true; });
    scrim.hidden = true;
    lockY = null;
    document.body.classList.remove('locked');
    main.inert = false; foot.inert = false;
    if (was && !keepOpener && opener && document.contains(opener)) opener.focus({ preventScroll: true });
    if (!keepOpener) opener = null;
  }
  function closeOverlay() {
    if (!current.overlay) return closeSheets(false);
    // Opened from within the page: step back so the phone's back gesture and the close button agree.
    if (pushedOverlay) { history.back(); } else { go(hashOf(current.base, null), true); }
  }

  function openItem(id) {
    var it = D.items[id];
    var body = $('#sheet-body');
    body.textContent = '';
    if (it.ph) {
      var img = el('img', 'sheet-photo');
      img.src = '/media/p/' + it.ph + '-800.webp';
      img.alt = tx(it.n); img.width = 800; img.height = 600; img.decoding = 'async';
      body.appendChild(img);
    }
    var where = [tx(D.cats[it.s])];
    if (it.c !== it.s) where.push(tx(D.cats[it.c]));
    body.appendChild(el('p', 'sheet-where', where.join(' › ')));
    var h = el('h2', 'sheet-title', tx(it.n)); h.id = 'sheet-title';
    body.appendChild(h);
    if (it.so) body.appendChild(el('p', 'sheet-sold', tx(D.ui.soldOut)));
    if (tx(it.d)) body.appendChild(el('p', 'sheet-desc', tx(it.d)));
    if (it.t && it.t.length) {
      var ul = el('ul', 'sheet-tags');
      it.t.forEach(function (t) { if (D.tags[t]) ul.appendChild(el('li', null, tx(D.tags[t]))); });
      body.appendChild(ul);
    }
    var pl = el('ul', 'sheet-prices');
    it.p.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', 'l', tx(p[0])));
      li.appendChild(el('span', 'p', fmt(p[1])));
      pl.appendChild(li);
    });
    body.appendChild(pl);
    // a big card in the venue's own language, for pointing at when ordering
    if (D.src && D.src !== lang) {
      var si = LANGS.indexOf(D.src);
      var inSrc = function (v) { return v == null ? '' : typeof v === 'string' ? v : v[si] || v[0]; };
      var card = el('div', 'waiter-card'); card.hidden = true; card.lang = D.src;
      var wn = el('p', 'waiter-name', inSrc(it.n)); wn.lang = D.src;
      card.appendChild(wn);
      var wl = el('ul', 'waiter-prices');
      it.p.forEach(function (p) {
        var li = el('li');
        if (inSrc(p[0])) li.appendChild(el('span', 'l', inSrc(p[0])));
        li.appendChild(el('span', 'p', fmt(p[1])));
        wl.appendChild(li);
      });
      card.appendChild(wl);
      var wb = el('button', 'waiter-btn', tx(D.ui.showWaiter)); wb.type = 'button'; wb.setAttribute('aria-expanded', 'false');
      wb.addEventListener('click', function () {
        var on = card.hidden;
        card.hidden = !on;
        body.classList.toggle('waiter-on', on);
        wb.textContent = tx(on ? D.ui.hideWaiter : D.ui.showWaiter);
        wb.setAttribute('aria-expanded', String(on));
        if (on) card.scrollIntoView({ block: 'nearest' });
      });
      body.appendChild(wb);
      body.appendChild(card);
    }
    showSheet($('#sheet'));
  }
  function openInfo() { showSheet($('#info')); }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!$('#lang-menu').hidden) { toggleLangMenu(false); $('#lang-btn').focus({ preventScroll: true }); return; }
      if (current.overlay) closeOverlay();
    }
  });

  /* ---------- language ---------- */
  function toggleLangMenu(force) {
    var m = $('#lang-menu'), b = $('#lang-btn');
    var open = force === undefined ? m.hidden : force;
    m.hidden = !open;
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { var cur = $('.lang-opt[aria-pressed=true]', m); if (cur) cur.focus({ preventScroll: true }); }
  }
  document.addEventListener('pointerdown', function (e) {
    if (!$('#lang-menu').hidden && !e.target.closest('.lang')) toggleLangMenu(false);
  });
  function setLang(l, user) {
    if (LANGS.indexOf(l) < 0) return;
    if (user) store.set('qm.lang', l);
    if (l === lang) return;
    // Keep the row at the top of the screen in place while text lengths change.
    var anchor = null, anchorTop = 0, line = stickyOffset();
    var cv = views[current.view];
    if (cv) {
      var rows = $$('.item, .group-title, .subgroup-title', cv);
      for (var i = 0; i < rows.length; i++) { var rt = rows[i].getBoundingClientRect(); if (rt.top >= line - 2) { anchor = rows[i]; anchorTop = rt.top; break; } }
    }
    lang = l;
    doc.lang = l; doc.setAttribute('data-lang', l);
    doc.dir = (D.rtl || []).indexOf(l) >= 0 ? 'rtl' : 'ltr';
    var opt = $('.lang-opt[data-lang="' + l + '"]');
    $('#lang-short').textContent = opt ? opt.getAttribute('data-short') : l.toUpperCase();
    $$('.lang-opt').forEach(function (o) { o.setAttribute('aria-pressed', o.getAttribute('data-lang') === l ? 'true' : 'false'); });
    $$('[data-k]').forEach(function (n) {
      var k = n.getAttribute('data-k').split(':');
      var v;
      if (k[0] === 'u') v = D.ui[k[1]];
      else if (k[0] === 'c') v = D.cats[k[1]];
      else if (k[0] === 'i') v = D.items[k[1]] && D.items[k[1]].n;
      else if (k[0] === 'd') v = D.items[k[1]] && D.items[k[1]].d;
      else if (k[0] === 'l') v = D.items[k[1]] && D.items[k[1]].p[+k[2]] && D.items[k[1]].p[+k[2]][0];
      else if (k[0] === 'x' && k[1] === 'updated') v = D.updated;
      if (v !== undefined) n.textContent = tx(v);
    });
    var q = $('#q');
    try { q.placeholder = JSON.parse(q.getAttribute('data-ph'))[LANGS.indexOf(l)]; } catch (e) { /* keep */ }
    $$('[data-now-name]').forEach(function (n) { n.removeAttribute('data-for'); });
    if (current.view === 'search') runSearch();
    if (current.overlay && current.overlay.item) { var st = $('#sheet').scrollTop; openItem(current.overlay.item); $('#sheet').scrollTop = st; }
    var keep = function () {
      if (!anchor) return;
      var delta = anchor.getBoundingClientRect().top - anchorTop;
      if (Math.abs(delta) < 1) return;
      if (lockY !== null) { lockY += delta; window.scrollTo(0, lockY); } else window.scrollBy(0, delta);
    };
    keep();
    // Another script's font file may still be loading; hold the row in place once it has.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { requestAnimationFrame(keep); });
    spy(true);
  }

  /* ---------- search ---------- */
  var KA = { 'ა': 'a', 'ბ': 'b', 'გ': 'g', 'დ': 'd', 'ე': 'e', 'ვ': 'v', 'ზ': 'z', 'თ': 't', 'ი': 'i', 'კ': 'k', 'ლ': 'l', 'მ': 'm', 'ნ': 'n', 'ო': 'o', 'პ': 'p', 'ჟ': 'zh', 'რ': 'r', 'ს': 's', 'ტ': 't', 'უ': 'u', 'ფ': 'p', 'ქ': 'k', 'ღ': 'gh', 'ყ': 'q', 'შ': 'sh', 'ჩ': 'ch', 'ც': 'ts', 'ძ': 'dz', 'წ': 'ts', 'ჭ': 'ch', 'ხ': 'kh', 'ჯ': 'j', 'ჰ': 'h' };
  var RU = { 'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'i', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya' };
  function fold(s) {
    s = String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = s[i]; out += KA[c] !== undefined ? KA[c] : RU[c] !== undefined ? RU[c] : c; }
    return out
      .replace(/kh/g, 'h').replace(/(ts|tz|tc)/g, 'c').replace(/sch/g, 's').replace(/sh/g, 's').replace(/ch/g, 'c')
      .replace(/zh/g, 'z').replace(/gh/g, 'g').replace(/dz/g, 'z').replace(/ph/g, 'p').replace(/f/g, 'p')
      .replace(/q/g, 'k').replace(/w/g, 'v').replace(/y/g, 'i').replace(/x/g, 'ks').replace(/j/g, 'dj')
      .replace(/(.)\1+/g, '$1').replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var index = null;
  function buildIndex() {
    index = Object.keys(D.items).map(function (id) {
      var it = D.items[id];
      var all = function (v) { return typeof v === 'string' ? [v] : (v || []); };
      var names = all(it.n).map(fold).join(' | ');
      var rest = all(it.d).concat(all(D.cats[it.c]), all(D.cats[it.s])).concat((it.t || []).map(function (t) { return D.tags[t] ? all(D.tags[t]).join(' ') : t; })).map(fold).join(' | ');
      return { id: id, names: names, rest: rest };
    });
  }
  function wordAt(hay, t) {
    var at = -1;
    while ((at = hay.indexOf(t, at + 1)) >= 0) if (at === 0 || hay.charAt(at - 1) === ' ') return at;
    return -1;
  }
  function plural(n, forms) {
    var f = String(forms).split('|');
    if (f.length < 2) return f[0];
    var cat = n === 1 ? 'one' : 'other';
    try { cat = new Intl.PluralRules(document.documentElement.lang).select(n); } catch (e) { /* keep the simple rule */ }
    var at = { one: 0, few: 1, many: 2 }[cat];
    return f[at === undefined ? f.length - 1 : Math.min(at, f.length - 1)];
  }
  function noResults(box) {
    box.appendChild(el('p', 'empty-results', tx(D.ui.noResults)));
    var a = el('button', 'browse-all', tx(D.ui.browseAll)); a.type = 'button'; a.setAttribute('data-go', 'home');
    box.appendChild(a);
  }
  function score(entry, toks) {
    var s = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      // a two-letter token (often what is left of a typo once letters fold) only counts at the start of a word
      var ni = t.length > 2 ? entry.names.indexOf(t) : wordAt(entry.names, t);
      if (ni >= 0) s += ni === 0 || entry.names.charAt(ni - 1) === ' ' ? 3 : 2;
      else if ((t.length > 2 ? entry.rest.indexOf(t) : wordAt(entry.rest, t)) >= 0) s += 1;
      else return 0;
    }
    return s;
  }
  function runSearch() {
    var q = $('#q').value;
    var box = $('#results'), meta = $('#results-meta');
    box.textContent = '';
    var toks = fold(q).split(' ').filter(function (t) { return t.length > 1; });
    if (q.trim().length < 2) { meta.textContent = ''; return; }
    if (!toks.length) { meta.textContent = ''; noResults(box); return; }
    if (!index) buildIndex();
    var hits = [];
    index.forEach(function (e, n) { var s = score(e, toks); if (s) hits.push({ id: e.id, s: s, n: n }); });
    hits.sort(function (a, b) { return b.s - a.s || a.n - b.n; });
    meta.textContent = hits.length ? hits.length + ' ' + plural(hits.length, tx(D.ui.results)) : '';
    if (!hits.length) { noResults(box); return; }
    var ul = el('ul', 'items');
    hits.slice(0, 80).forEach(function (h) { ul.appendChild(rowFor(h.id, q)); });
    box.appendChild(ul);
  }
  function rowFor(id, q) {
    var it = D.items[id];
    var li = el('li', 'item' + (it.so ? ' sold-out' : ''));
    var b = el('button', 'item-btn'); b.type = 'button'; b.setAttribute('data-item', id); b.setAttribute('aria-haspopup', 'dialog');
    var m = el('span', 'item-main');
    var name = el('span', 'item-name');
    highlight(name, tx(it.n), q);
    m.appendChild(name);
    var where = tx(D.cats[it.s]) + (it.c !== it.s ? ' › ' + tx(D.cats[it.c]) : '');
    m.appendChild(el('span', 'item-desc', where));
    if (it.so) m.appendChild(el('span', 'item-flag', tx(D.ui.soldOut)));
    b.appendChild(m);
    var single = it.p.length === 1 && !tx(it.p[0][0]);
    if (single) b.appendChild(el('span', 'item-price', fmt(it.p[0][1])));
    else {
      var ps = el('span', 'item-prices');
      it.p.forEach(function (p, n) {
        var v = el('span', 'v');
        if (n > 0) { var sep = el('span', 'sep', '·'); sep.setAttribute('aria-hidden', 'true'); v.appendChild(sep); }
        if (tx(p[0])) v.appendChild(el('span', 'vl', tx(p[0])));
        v.appendChild(document.createTextNode(' '));
        v.appendChild(el('span', 'vp', fmt(p[1])));
        ps.appendChild(v);
      });
      b.appendChild(ps);
    }
    li.appendChild(b);
    return li;
  }
  function highlight(node, text, q) {
    var lower = text.toLowerCase(), words = q.toLowerCase().split(/\s+/).filter(Boolean), best = -1, len = 0;
    for (var i = 0; i < words.length; i++) { var at = lower.indexOf(words[i]); if (at >= 0 && words[i].length > len) { best = at; len = words[i].length; } }
    if (best < 0) { node.textContent = text; return; }
    node.appendChild(document.createTextNode(text.slice(0, best)));
    node.appendChild(el('mark', null, text.slice(best, best + len)));
    node.appendChild(document.createTextNode(text.slice(best + len)));
  }
  var qInput = $('#q');
  qInput.addEventListener('input', function () {
    var has = qInput.value.trim() !== '';
    if (has && current.view !== 'search') go('#/q', false);
    else if (!has && current.view === 'search') go('', true);
    else runSearch();
  });
  $('#search-form').addEventListener('submit', function (e) { e.preventDefault(); qInput.blur(); });

  /* ---------- scroll-spy: chips, "Now showing", progress ---------- */
  var ticking = false;
  function spy(force) {
    if (current.view.indexOf('s:') !== 0) return;
    var view = views[current.view];
    var groups = $$('.group', view);
    var nowName = $('[data-now-name]', view), now = $('[data-now]', view), prog = $('[data-progress]', view);
    var line = stickyOffset() + 8, active = null;
    for (var i = 0; i < groups.length; i++) { if (groups[i].getBoundingClientRect().top <= line) active = groups[i]; else break; }
    var id = active ? active.getAttribute('data-group') : (groups[0] && groups[0].getAttribute('data-group'));
    if (nowName && (force || nowName.getAttribute('data-for') !== id)) {
      nowName.setAttribute('data-for', id || '');
      var sec = current.view.slice(2);
      nowName.textContent = tx(D.cats[id || sec]);
      now.setAttribute('href', '#/s/' + sec + (id ? '/' + id : ''));
    }
    var activeId = active ? id : null;
    if (force || view.getAttribute('data-active') !== String(activeId)) {
      view.setAttribute('data-active', String(activeId));
      $$('.chip', view).forEach(function (c) {
        if (c.getAttribute('data-chip') === activeId) {
          c.setAttribute('aria-current', 'true');
          var strip = c.parentNode;
          strip.scrollTo({ left: c.offsetLeft - strip.clientWidth / 2 + c.clientWidth / 2, behavior: force ? 'auto' : 'smooth' });
        } else c.removeAttribute('aria-current');
      });
    }
    if (prog && prog.offsetParent !== null) {
      var top = view.offsetTop, h = view.offsetHeight - window.innerHeight + stickyOffset();
      var p = h > 0 ? Math.min(1, Math.max(0, (window.scrollY - top + stickyOffset()) / h)) : 1;
      prog.style.width = (p * 100).toFixed(1) + '%';
    }
  }
  window.addEventListener('scroll', function () {
    if (lockY !== null && Math.abs(window.scrollY - lockY) > 1) { window.scrollTo(0, lockY); return; }
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; spy(); });
  }, { passive: true });

  /* ---------- info: copy Wi-Fi password ---------- */
  function copy(btn) {
    var v = btn.getAttribute('data-copy');
    var done = function () { btn.textContent = tx(D.ui.copied); setTimeout(function () { btn.textContent = tx(D.ui.copy); }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(v).then(done, function () { /* ignore */ });
  }

  /* ---------- offline ---------- */
  var off = $('#offline-note');
  function net() { off.hidden = navigator.onLine !== false; }
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () { /* no offline copy */ }); });
  }

  /* ---------- start ---------- */
  var saved = store.get('qm.lang');
  var urlLang = new URLSearchParams(location.search).get('lang');
  if (!urlLang && saved && saved !== lang) setLang(saved, false);
  else if (urlLang) store.set('qm.lang', urlLang);
  current.view = 'home';
  Object.keys(views).forEach(function (k) { views[k].hidden = k !== 'home'; });
  if (parse(location.hash).view === 'search') history.replaceState(null, '', location.pathname + location.search);
  render();
})();
