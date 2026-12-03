/* Russian admin: translates what the page's own scripts write (status lines, previews, errors) with the same
   dictionary the server used for the HTML. See src/lib/admin-i18n.ts. Expects window.__qmRU = { english: russian }. */
(function () {
  var dict = window.__qmRU; if (!dict) return;
  var exact = new Map(), pats = [];
  Object.keys(dict).forEach(function (k) {
    if (!/\{\w+\}/.test(k)) { exact.set(k, dict[k]); return; }
    var names = [];
    var src = k.split(/(\{\w+\})/).map(function (p) {
      var m = /^\{(\w+)\}$/.exec(p);
      if (m) { names.push(m[1]); return '([\\s\\S]+?)'; }
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    pats.push({ re: new RegExp('^' + src + '$'), out: dict[k], names: names });
  });
  pats.sort(function (a, b) { return b.re.source.length - a.re.source.length; });
  function tr(s, depth) {
    depth = depth || 0;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2].replace(/\s+/g, ' ');
    if (!/[A-Za-z]/.test(core)) return s;
    var hit = exact.get(core);
    if (hit === undefined && depth < 3) {
      for (var i = 0; i < pats.length; i++) {
        var r = pats[i].re.exec(core); if (!r) continue;
        var p = pats[i];
        hit = p.out.replace(/\{(\w+)\}/g, function (_, n) { return tr(r[p.names.indexOf(n) + 1] || '', depth + 1); });
        break;
      }
    }
    return hit === undefined ? s : m[1] + hit + m[3];
  }
  window.qmT = function (s) { return tr(s); };
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'label'];
  // data-nt marks the restaurant's own text (file headers, names) that must stay as it is
  function skip(n) { var p = n.parentNode; return !p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName) || !!(p.closest && p.closest('[data-nt]')); }
  function text(n) { if (skip(n)) return; var t = tr(n.data, 0); if (t !== n.data) n.data = t; }
  function attrs(el) { ATTRS.forEach(function (a) { var v = el.getAttribute(a); if (v) { var t = tr(v, 0); if (t !== v) el.setAttribute(a, t); } }); }
  function walk(root) {
    if (root.nodeType === 3) { text(root); return; }
    if (root.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(root.nodeName) || root.closest('[data-nt]')) return;
    attrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var n; while ((n = w.nextNode())) { if (n.nodeType === 3) text(n); else attrs(n); }
  }
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') text(m.target);
      else if (m.type === 'attributes') attrs(m.target);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  var c = window.confirm; window.confirm = function (s) { return c.call(window, tr(String(s), 0)); };
  var a = window.alert; window.alert = function (s) { return a.call(window, tr(String(s), 0)); };
})();
