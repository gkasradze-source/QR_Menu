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
  // With a front page, the sections list is its own view ("menu"); search and "back" lead there.
  var HUB = views.menu ? 'menu' : 'home';
  var HUB_HASH = views.menu ? '#/menu' : '';
  var lastHub = 'home';
  var scrollMemo = {};
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function parse(hash) {
    var h = (hash || '').replace(/^#\/?/, '');
    var overlay = null, m;
    if ((m = /(?:^|\/)i\/([^/]+)$/.exec(h))) { overlay = { item: decodeURIComponent(m[1]) }; h = h.slice(0, m.index); }
    else if ((m = /(?:^|\/)info$/.exec(h))) { overlay = { info: true }; h = h.slice(0, m.index); }
    var parts = h.split('/').filter(Boolean);
    if (parts[0] === 's' && parts[1] && views['s:' + parts[1]]) return { view: 's:' + parts[1], cat: parts[2] || null, overlay: overlay, base: h };
    if (parts[0] === 'menu' && views.menu) return { view: 'menu', cat: null, overlay: overlay, base: 'menu' };
    if (parts[0] === 'p' && parts[1] && views['p:' + parts[1]]) return { view: 'p:' + parts[1], cat: null, overlay: overlay, base: h };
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
      Object.keys(views).forEach(function (k) { views[k].hidden = !(k === r.view || (r.view === 'search' && k === HUB)); });
      doc.classList.toggle('searching', r.view === 'search');
      if (r.view !== 'home') doc.classList.remove('hero-visible');
      if (D.home) { doc.classList.toggle('at-landing', r.view === 'home'); doc.classList.toggle('at-page', r.view.indexOf('p:') === 0); }
      if (r.view === 'home' || r.view === 'menu') lastHub = r.view;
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
        window.scrollTo(0, r.view === 'home' || r.view === 'menu' ? scrollMemo[r.view] || 0 : 0);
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
    if (goTo === 'home') {
      if ($('#q').value) $('#q').value = '';
      // a list's back button returns to where the guest came from: the front page or the full menu
      if (D.home && (t.classList.contains('back') || t.classList.contains('browse-all')) && current.view !== 'menu' && (lastHub === 'menu' || current.view === 'search' || t.classList.contains('browse-all'))) { go(HUB_HASH, current.view === 'search'); return; }
      go('', current.view === 'home'); return;
    }
    if (goTo === 'menu') { go(HUB_HASH || '', current.view === HUB); return; }
    if (goTo === 'search-focus') { go('', false); var q = $('#q'); q.focus(); q.scrollIntoView({ block: 'center' }); return; }
    if (t.hasAttribute('data-item')) { go(hashOf(current.base, { item: t.getAttribute('data-item') }), false); return; }
    if (t.id === 'info-btn' || t.matches('a[href="#/info"]')) { e.preventDefault(); go(hashOf(current.base, { info: true }), false); return; }
    if (t.hasAttribute('data-close')) { closeOverlay(); return; }
    if (t.id === 'lang-btn') { toggleLangMenu(); return; }
    if (t.hasAttribute('data-lang')) { setLang(t.getAttribute('data-lang'), true); toggleLangMenu(false); $('#lang-btn').focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-copy')) { copy(t); return; }
    if (t.hasAttribute('data-al-open')) { openAllergy(); return; }
    if (t.hasAttribute('data-rate')) { openRate(+t.getAttribute('data-rate')); return; }
    if (t.hasAttribute('data-more')) { openMore(t); return; }
    if (t.hasAttribute('data-call')) { startCall(t.getAttribute('data-call')); return; }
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
    if (it.a || D.fx.al.length) body.appendChild(allergenBlock(it));
    var pl = el('ul', 'sheet-prices');
    it.p.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', 'l', tx(p[0])));
      li.appendChild(el('span', 'p', fmt(p[1])));
      pl.appendChild(li);
    });
    body.appendChild(pl);
    if (it.k != null) body.appendChild(el('p', 'sheet-kcal', it.k + ' ' + fxt('kcal')));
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
      else if (fxSheet && !fxSheet.hidden) closeSheets(false);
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
      else if (k[0] === 'v') v = D.vi && D.vi[k[1]];
      else if (k[0] === 'h') {
        v = D.home && D.home[k.slice(1).join(':')];
        // tile titles keep their last word in its own span (the accent in the dark look)
        if (v !== undefined && n.hasAttribute('data-split')) {
          var str = tx(v), sp = str.replace(/\s+$/, '').lastIndexOf(' ');
          n.textContent = sp > 0 ? str.slice(0, sp + 1) : str;
          n.appendChild(el('em', null, sp > 0 ? str.slice(sp + 1) : ''));
          return;
        }
      }
      else if (k[0] === 'f') { n.textContent = fxt(k[1]).replace('{n}', k[2] || ''); return; }
      if (v !== undefined) n.textContent = tx(v);
    });
    var q = $('#q');
    try { q.placeholder = JSON.parse(q.getAttribute('data-ph'))[LANGS.indexOf(l)]; } catch (e) { /* keep */ }
    $$('[data-now-name]').forEach(function (n) { n.removeAttribute('data-for'); });
    if (current.view === 'search') runSearch();
    if (current.overlay && current.overlay.item) { var st = $('#sheet').scrollTop; openItem(current.overlay.item); $('#sheet').scrollTop = st; }
    if (fxSheet && !fxSheet.hidden && fxRender) fxRender();
    if (gLoaded) loadGoogle();
    markAllergens();
    var keep = function () {
      if (!anchor) return;
      var delta = anchor.getBoundingClientRect().top - anchorTop;
      if (Math.abs(delta) < 1) return;
      if (lockY !== null) { lockY += delta; window.scrollTo(0, lockY); } else window.scrollBy(0, delta);
    };
    keep();
    // Another script's font file may still be loading; hold the row in place once it has.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { requestAnimationFrame(keep); });
      // the new language's letters can sit in font files that only start loading now: follow each one for a moment
      var onFont = function () { requestAnimationFrame(keep); };
      if (document.fonts.addEventListener) { document.fonts.addEventListener('loadingdone', onFont); setTimeout(function () { document.fonts.removeEventListener('loadingdone', onFont); }, 4000); }
    }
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
    else if (!has && current.view === 'search') go(HUB_HASH, true);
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

  /* ---------- reviews, allergens, waiter calls ---------- */
  var FX = D.fx || { ui: {}, al: [] };
  function fxt(k) { return tx(FX.ui[k]); }
  var fxSheet = $('#fx'), fxBody = $('#fx-body'), fxRender = null;
  var ss = {
    get: function (k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  function svg(d) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.appendChild(p);
    return s;
  }
  function button(cls, text, onClick) { var b = el('button', cls, text); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; }
  /** Fills the feature sheet; `draw` runs again when the guest switches language. */
  function openFx(draw) {
    fxRender = function () { fxBody.textContent = ''; draw(fxBody); };
    fxRender();
    closeSheets(true);
    showSheet(fxSheet);
  }
  function post(action, body) {
    return fetch('/api/g/' + encodeURIComponent(D.slug) + '/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  }

  /* allergens: in the dish card, and a filter the guest sets once */
  var AL_ICON = [
    'M12 21V8M12 10c-2.5-.4-4-2.2-4-4.5 2.5.3 4 2 4 4.5zm0 0c2.5-.4 4-2.2 4-4.5-2.5.3-4 2-4 4.5zM12 15c-2.5-.4-4-2.2-4-4.5 2.5.3 4 2 4 4.5zm0 0c2.5-.4 4-2.2 4-4.5-2.5.3-4 2-4 4.5z',
    'M6 7c4-3 11-2 12 4 .5 3-2 6-6 6H9M9 17l-2 3M12 17l-1 3M18 11h3M6 7 4 5M6 7 3 8',
    'M12 3c3.5 0 6.5 5.5 6.5 10.5a6.5 6.5 0 0 1-13 0C5.5 8.5 8.5 3 12 3z',
    'M3 12c3-4 8-5 12-2l4-3v10l-4-3c-4 3-9 2-12-2zM8 11.5v.01',
    'M9 4a4 4 0 0 1 4 4c0 1-.5 1.5-.5 2.5S15 12 15 14.5A4.5 4.5 0 0 1 6 15c0-2 1.5-2.5 1.5-4S5 9 5 8a4 4 0 0 1 4-4z',
    'M5 19c-1-6 4-14 14-14 1 7-5 14-14 14zM9 15h.01M12 12h.01M15 9h.01',
    'M9.5 3h5M10 3v3L8 9.5V20a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V9.5L14 6V3M8 13h8',
    'M5 10h14a7 7 0 0 1-14 0zM5 10c0-3 3-5 7-5s7 2 7 5M12 5V3',
    'M9 21c0-6 1-11 3-17M15 21c0-6-1-11-3-17M12 4c-2 0-4 1-5 3M12 4c2 0 4 1 5 3',
    'M7.5 8h9v12a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1zM9 8V5h6v3M11 3h2',
    'M7 9c0-2 1-4 2-4s2 2 2 4-1 3-2 3-2-1-2-3zM14 15c0-2 1-4 2-4s2 2 2 4-1 3-2 3-2-1-2-3zM6 18c0-1.5.8-3 1.5-3S9 16.5 9 18s-.8 2-1.5 2S6 19.5 6 18z',
    'M8 3h8l-1 6a3 3 0 0 1-6 0zM12 12v8M9 21h6',
    'M12 21v-9M12 12c-3 0-5-2-5-5 3 0 5 2 5 5zm0 0c3 0 5-2 5-5-3 0-5 2-5 5zM12 7c-1.5-1-2-2.5-1.5-4 1.5.5 2 2 1.5 4z',
    'M4 18c0-7 3.5-13 8-13s8 6 8 13zM12 5v13M8 7.5 9.5 18M16 7.5 14.5 18M3 18h18',
  ];
  function alChip(n, cls) { var c = el('span', cls || 'al-chip'); c.appendChild(svg(AL_ICON[n])); c.appendChild(document.createTextNode(tx(FX.al[n]))); return c; }
  function allergenBlock(it) {
    var box = el('div', 'sheet-allergens');
    box.appendChild(el('p', 'sheet-h', fxt('allergens')));
    if (!it.a) { box.appendChild(el('p', 'al-note', fxt('alNotListed'))); return box; }
    if (!it.a.length) box.appendChild(el('p', 'al-none', fxt('noAllergens')));
    else { var w = el('div', 'al-chips'); it.a.forEach(function (n) { var c = alChip(n); if (avoid.indexOf(n) >= 0) c.classList.add('hit'); w.appendChild(c); }); box.appendChild(w); }
    box.appendChild(el('p', 'al-note', fxt('alSafety')));
    return box;
  }
  var avoid = (function () { try { var a = JSON.parse(store.get('qm.al') || '[]'); return Array.isArray(a) ? a.filter(function (n) { return n >= 0 && n < FX.al.length; }) : []; } catch (e) { return []; } })();
  function markAllergens() {
    if (!FX.al.length) return;
    $$('.item').forEach(function (li) {
      var b = $('[data-item]', li), it = b && D.items[b.getAttribute('data-item')];
      var old = $('.al-warn', li); if (old) old.remove();
      li.classList.remove('al-hit', 'al-unknown');
      if (!it || !avoid.length) return;
      var hits = it.a ? avoid.filter(function (n) { return it.a.indexOf(n) >= 0; }) : null;
      if (hits && !hits.length) return;
      li.classList.add(hits ? 'al-hit' : 'al-unknown');
      var w = el('span', 'al-warn', hits ? fxt('contains') + ': ' + hits.map(function (n) { return tx(FX.al[n]).toLowerCase(); }).join(', ') : fxt('unknown'));
      var m = $('.item-main', li) || b;
      m.appendChild(w);
    });
    $$('[data-al-count]').forEach(function (c) { c.hidden = !avoid.length; c.textContent = avoid.length || ''; });
    $$('.al-open').forEach(function (b) { b.classList.toggle('on', !!avoid.length); });
    $$('.al-open-text').forEach(function (s) { s.textContent = avoid.length ? fxt('avoiding').replace('{n}', avoid.length) : fxt('allergies'); });
  }
  function openAllergy() {
    var pick = avoid.slice();
    openFx(function (b) {
      var h = el('h2', 'sheet-title', fxt('allergies')); h.id = 'fx-title'; b.appendChild(h);
      b.appendChild(el('p', 'fx-sub', fxt('alSub')));
      var w = el('div', 'al-chips al-pick');
      FX.al.forEach(function (_, n) {
        var c = button('al-chip' + (pick.indexOf(n) >= 0 ? ' on' : ''), null, function () {
          var at = pick.indexOf(n);
          if (at >= 0) pick.splice(at, 1); else pick.push(n);
          c.classList.toggle('on', at < 0); c.setAttribute('aria-pressed', String(at < 0));
        });
        c.setAttribute('aria-pressed', String(pick.indexOf(n) >= 0));
        c.appendChild(svg(AL_ICON[n])); c.appendChild(document.createTextNode(tx(FX.al[n])));
        w.appendChild(c);
      });
      b.appendChild(w);
      var row = el('div', 'fx-actions');
      row.appendChild(button('fx-btn primary', fxt('showMenu'), function () { avoid = pick.sort(function (x, y) { return x - y; }); store.set('qm.al', JSON.stringify(avoid)); markAllergens(); closeSheets(false); }));
      row.appendChild(button('fx-btn', fxt('clear'), function () { pick = []; $$('.al-pick .al-chip', b).forEach(function (c) { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); }); }));
      b.appendChild(row);
      b.appendChild(el('p', 'fx-note', fxt('alSafety')));
    });
  }

  /* reviews: stars are saved on the tap; low ratings go to the manager, high ones are asked for Google */
  var STAR = 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z';
  var review = ss.get('qm.review.' + D.slug);
  function starsRow(on, onPick) {
    var r = el('div', 'rate-stars');
    for (var n = 1; n <= 5; n++) (function (n) {
      var b = button('star' + (n <= on ? ' on' : ''), null, function () { onPick(n); });
      b.appendChild(svg(STAR)); b.appendChild(el('span', 'sr-only', fxt('starsOf').replace('{n}', n)));
      b.setAttribute('aria-pressed', String(n === on));
      r.appendChild(b);
    })(n);
    return r;
  }
  function openRate(stars) {
    var state = { stars: stars || (review && review.stars) || 0, sent: false, busy: false };
    var save = function (n) {
      state.stars = n;
      var done = function (r) { review = { id: r.id, key: r.key, stars: n, google: r.google || '' }; ss.set('qm.review.' + D.slug, review); fxRender(); };
      if (review && review.id) { post('review-note', { id: review.id, key: review.key, stars: n }).then(function () { review.stars = n; ss.set('qm.review.' + D.slug, review); fxRender(); }, function () { fxRender(); }); return; }
      post('review', { stars: n, lang: lang, table: table && table.code }).then(done, function () { fxRender(); });
    };
    openFx(function (b) {
      var s = state.stars;
      if (!s) {
        var h0 = el('h2', 'sheet-title', fxt('rateQ')); h0.id = 'fx-title'; b.appendChild(h0);
        b.appendChild(el('p', 'fx-sub', fxt('rateHint')));
        b.appendChild(starsRow(0, save));
        return;
      }
      b.appendChild(starsRow(s, save));
      if (state.sent) { var hs = el('h2', 'sheet-title', fxt('noteSent')); hs.id = 'fx-title'; b.appendChild(hs); return; }
      var low = s <= 3;
      var h = el('h2', 'sheet-title', low ? fxt('lowTitle') : fxt('thanks')); h.id = 'fx-title'; b.appendChild(h);
      var g = review && review.google;
      if (!low && g) {
        b.appendChild(el('p', 'fx-sub', fxt('highSub')));
        var a = el('a', 'fx-btn primary', fxt('google')); a.href = g; a.target = '_blank'; a.rel = 'noopener';
        b.appendChild(a);
      }
      b.appendChild(el('p', 'fx-sub', low ? fxt('lowSub') : fxt('highNote')));
      var note = el('textarea', 'fx-field'); note.maxLength = 1000; note.rows = 3; note.placeholder = fxt('notePh'); note.setAttribute('aria-label', fxt('notePh'));
      b.appendChild(note);
      var contact = el('input', 'fx-field'); contact.maxLength = 120; contact.placeholder = fxt('contactPh'); contact.setAttribute('aria-label', fxt('contactPh')); contact.autocomplete = 'email';
      if (low) b.appendChild(contact);
      var send = button('fx-btn' + (low || !g ? ' primary' : ''), low ? fxt('sendManager') : fxt('send'), function () {
        if (!review || state.busy || (!note.value.trim() && !contact.value.trim())) return;
        state.busy = true; send.disabled = true;
        post('review-note', { id: review.id, key: review.key, note: note.value, contact: contact.value, stars: s })
          .then(function () { state.sent = true; state.busy = false; fxRender(); }, function () { state.busy = false; send.disabled = false; });
      });
      b.appendChild(send);
      if (low && g) {
        var p = el('p', 'fx-note'); p.appendChild(document.createTextNode(fxt('orGoogle') + ' '));
        var ga = el('a', null, fxt('google')); ga.href = g; ga.target = '_blank'; ga.rel = 'noopener'; p.appendChild(ga);
        b.appendChild(p);
      }
      if (!low) b.appendChild(button('fx-btn ghost', fxt('notNow'), function () { closeSheets(false); }));
    });
    if (stars) save(stars);
  }

  /* waiter calls: only after a table's QR code (?t=), remembered for this visit, never in a shared link */
  var table = null;
  function initTable() {
    if (!FX.w) return;
    var params = new URLSearchParams(location.search), code = params.get('t');
    if (code) {
      ss.set('qm.table', { code: code, slug: D.slug, at: Date.now() });
      params.delete('t');
      var q = params.toString();
      history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
    }
    var saved = ss.get('qm.table');
    if (!saved || saved.slug !== D.slug || Date.now() - saved.at > 4 * 3600000 || !/^[a-z2-9]{7}$/.test(saved.code)) return;
    fetch('/api/g/' + encodeURIComponent(D.slug) + '/table?code=' + saved.code, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (t) {
        if (!t) return;
        table = { code: saved.code, label: t.label };
        $('#tbar-name').textContent = t.label;
        $('#tbar').hidden = false;
        doc.classList.add('has-tbar');
      }, function () { /* offline: no bar */ });
  }
  var call = null, poll = null;
  function startCall(kind) {
    if (!table) return;
    if (kind === 'bill' && FX.w.bill) {
      openFx(function (b) {
        var h = el('h2', 'sheet-title', fxt('payHow')); h.id = 'fx-title'; b.appendChild(h);
        b.appendChild(el('p', 'fx-sub', table.label));
        var o = el('div', 'fx-options');
        o.appendChild(button('fx-btn primary', fxt('byCard'), function () { send('bill_card'); }));
        o.appendChild(button('fx-btn primary', fxt('byCash'), function () { send('bill_cash'); }));
        b.appendChild(o);
      });
      return;
    }
    send('waiter');
  }
  function send(kind) {
    call = { kind: kind, status: 'sending' };
    showCall();
    post('call', { table: table.code, kind: kind }).then(function (r) {
      call = { kind: kind, id: r.id, key: r.key, status: r.status };
      showCall(); watch();
    }, function () { call = { kind: kind, status: 'failed' }; showCall(); });
  }
  function watch() {
    clearInterval(poll);
    poll = setInterval(function () {
      if (!call || !call.id || fxSheet.hidden) { clearInterval(poll); return; }
      fetch('/api/g/' + encodeURIComponent(D.slug) + '/call?id=' + call.id + '&key=' + call.key, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (r) { if (r && r.status !== call.status) { call.status = r.status; showCall(); } }, function () {});
    }, 8000);
  }
  function showCall() {
    openFx(function (b) {
      var c = call;
      if (c.status === 'failed') {
        var hf = el('h2', 'sheet-title', fxt('callFail')); hf.id = 'fx-title'; b.appendChild(hf);
        return;
      }
      var ring = el('div', 'fx-done' + (c.status === 'sending' ? ' busy' : ''));
      ring.appendChild(svg(c.kind === 'waiter' ? 'M6 16.5v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0' : 'M5 12.5l4.5 4.5L19 7.5'));
      b.appendChild(ring);
      var h = el('h2', 'sheet-title fx-center', c.kind === 'waiter' ? fxt('waiterSent') : fxt('billSent')); h.id = 'fx-title'; b.appendChild(h);
      var meta = table.label + (c.kind === 'bill_card' ? ' · ' + fxt('byCard') : c.kind === 'bill_cash' ? ' · ' + fxt('byCash') : '');
      b.appendChild(el('p', 'fx-sub fx-center', meta));
      if (c.status === 'seen') b.appendChild(el('p', 'fx-seen', fxt('seen')));
      if (c.id && (c.status === 'open' || c.status === 'seen')) {
        b.appendChild(button('fx-btn ghost', fxt('cancelCall'), function () {
          post('call-cancel', { id: c.id, key: c.key }).then(function () { call = null; closeSheets(false); }, function () {});
        }));
      }
    });
  }

  /* ---------- round photos: "N more" shows the rest of a group ---------- */
  function openMore(b) {
    var g = b.closest('.rg');
    g.classList.add('open');
    b.setAttribute('aria-expanded', 'true');
    b.hidden = true;
    var first = $('.rg-x .item-btn', g);
    if (first) first.focus({ preventScroll: true });
  }

  /* ---------- Google rating and reviews ---------- */
  // Fetched live when the guest scrolls near them (Google allows no stored copies), and again on a language change.
  var gBox = $('#gr'), gLoaded = false, gSeq = 0;
  function gStars(n) {
    var w = el('span', 'gr-stars'); w.setAttribute('aria-label', fxt('starsOf').replace('{n}', n));
    for (var i = 1; i <= 5; i++) { var st = svg('M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'); if (i > n) st.setAttribute('class', 'off'); w.appendChild(st); }
    return w;
  }
  function gLink(href, cls, text) { var a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }
  function gCard(r, url) {
    var c = el('article', 'gr-card'); c.setAttribute('role', 'listitem');
    var top = el('div', 'gr-who');
    var av;
    if (r.ap) { av = el('img', 'gr-av'); av.src = r.ap; av.alt = ''; av.loading = 'lazy'; av.referrerPolicy = 'no-referrer'; av.width = 36; av.height = 36; }
    else av = el('span', 'gr-av gr-av-x', (r.a || '?').charAt(0).toUpperCase());
    top.appendChild(av);
    var who = el('div', 'gr-by');
    who.appendChild(r.au ? gLink(r.au, 'gr-name', r.a) : el('span', 'gr-name', r.a));
    var meta = el('div', 'gr-meta'); meta.appendChild(gStars(r.s)); if (r.w) meta.appendChild(el('span', 'gr-when', r.w));
    who.appendChild(meta); top.appendChild(who); c.appendChild(top);
    if (r.t) c.appendChild(el('p', 'gr-text', r.t));
    var foot = el('p', 'gr-card-foot');
    if (r.tr) foot.appendChild(el('span', 'gr-tr', fxt('gTranslated')));
    foot.appendChild(gLink(r.u || url, 'gr-open', 'Google Maps'));
    c.appendChild(foot);
    return c;
  }
  function loadGoogle() {
    if (!gBox) return;
    gLoaded = true;
    var seq = ++gSeq, row = $('#gr-row');
    fetch('/api/g/' + encodeURIComponent(D.slug) + '/google?lang=' + lang, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (g) {
        if (seq !== gSeq) return;
        row.removeAttribute('aria-busy');
        row.textContent = '';
        var link = (g && (g.url || g.link)) || gBox.getAttribute('data-link');
        $('#gr-all').href = link;
        var has = g && g.reviews && g.reviews.length;
        $('#gr-order').hidden = !has;
        gBox.classList.toggle('gr-empty', !has);
        if (g && g.r) {
          var bd = $('#gr-badge'); bd.hidden = false; bd.href = link;
          var rs; try { rs = g.r.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); } catch (e) { rs = g.r.toFixed(1); }
          $('#gr-r').textContent = rs;
          $('#gr-n').textContent = '(' + g.n + ')';
          bd.setAttribute('aria-label', g.r.toFixed(1) + ' · ' + fxt('gCount').replace('{n}', g.n));
        }
        if (has) g.reviews.forEach(function (r) { row.appendChild(gCard(r, link)); });
      }, function () { if (seq === gSeq) { row.removeAttribute('aria-busy'); gBox.classList.add('gr-empty'); } });
  }
  if (gBox) {
    if ('IntersectionObserver' in window) {
      var gio = new IntersectionObserver(function (es) {
        if (es.some(function (e) { return e.isIntersecting; })) { gio.disconnect(); loadGoogle(); }
      }, { rootMargin: '0px 0px 300px 0px' });
      gio.observe(gBox);
    } else loadGoogle();
  }

  /* ---------- start ---------- */
  var saved = store.get('qm.lang');
  var urlLang = new URLSearchParams(location.search).get('lang');
  if (!urlLang && saved && saved !== lang) setLang(saved, false);
  else if (urlLang) store.set('qm.lang', urlLang);
  current.view = 'home';
  Object.keys(views).forEach(function (k) { views[k].hidden = k !== 'home'; });
  if (parse(location.hash).view === 'search') history.replaceState(null, '', location.pathname + location.search);
  initTable();
  markAllergens();
  render();
})();
