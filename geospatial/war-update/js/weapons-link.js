/* Daily War Update: auto-link weapon names to their Weapons & Capabilities brief.
   Loads weapons/aliases.json (built by scripts/weapons/build_weapons.py) and, whenever the
   event card, the brief pane or the full-brief dialog is re-rendered, wraps the FIRST mention
   of each weapon in that container in a link. Works on text nodes only, so existing markup,
   links, buttons, URLs and headings are never touched. Longest alias wins; word boundaries;
   case-insensitive except aliases flagged case-sensitive (e.g. "Patriot", "Grad"). */
(function (global) {
  'use strict';
  const SKIP = new Set(['A', 'BUTTON', 'SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'H1', 'H2', 'H3', 'H4', 'LABEL', 'SVG', 'IFRAME']);
  let IDX = null, RX = null, LOOK = null;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function compile(j) {
    IDX = j; LOOK = new Map();
    const al = j.a.slice().sort((x, y) => y[0].length - x[0].length);
    al.forEach((r) => { const k = r[0].toLowerCase(); if (!LOOK.has(k)) LOOK.set(k, []); LOOK.get(k).push(r); });
    RX = new RegExp('(?<![\\p{L}\\p{N}_-])(' + al.map((r) => esc(r[0])).join('|') + ')(?![\\p{L}\\p{N}_])', 'giu');
  }
  function skipEl(el, root) {
    for (let n = el; n && n !== root; n = n.parentElement) {
      if (SKIP.has(n.tagName) || (n.classList && (n.classList.contains('src-list') || n.classList.contains('sgtag') || n.classList.contains('wlink'))) || (n.dataset && 'nolink' in n.dataset)) return true;
    }
    return false;
  }
  function linkify(root) {
    if (!RX || !root) return;
    const done = new Set();
    root.querySelectorAll('a.wlink[data-w]').forEach((a) => done.add(a.dataset.w));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.nodeValue.length > 2 && !skipEl(t.parentElement, root)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const t of nodes) {
      const s = t.nodeValue; RX.lastIndex = 0; let m, last = 0, frag = null;
      while ((m = RX.exec(s))) {
        const hit = m[1], rec = (LOOK.get(hit.toLowerCase()) || []).find((r) => !r[2] || r[0] === hit); if (!rec) continue;
        const id = rec[1]; if (done.has(id)) continue;
        const a0 = s.lastIndexOf(' ', m.index) + 1, b0 = s.indexOf(' ', m.index + hit.length), tok = s.slice(a0, b0 < 0 ? s.length : b0);
        if (tok.includes('://') || tok.includes('www.') || /\.(com|org|ua|ru|net)\b/i.test(tok)) continue;   // inside a URL
        done.add(id); frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        const a = document.createElement('a'); a.className = 'wlink'; a.dataset.w = id; a.href = IDX.base + id + '/'; a.target = '_blank'; a.rel = 'noopener';
        a.title = 'Weapons & Capabilities: ' + IDX.w[id][0] + ' (reported specs and sources)'; a.textContent = hit; frag.appendChild(a);
        last = m.index + hit.length;
      }
      if (frag) { frag.appendChild(document.createTextNode(s.slice(last))); t.parentNode.replaceChild(frag, t); }
    }
  }
  function watch(el) {
    if (!el) return;
    const obs = new MutationObserver(() => { linkify(el); obs.takeRecords(); });
    obs.observe(el, { childList: true, subtree: true });
    linkify(el); obs.takeRecords();
  }
  function init(targets) {
    fetch('weapons/aliases.json', { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).then((j) => {
      if (!j || !j.a) return; compile(j); (targets || []).forEach((sel) => watch(document.querySelector(sel)));
    }).catch(() => {});
  }
  global.WarWeapons = { init: init, linkify: linkify, ready: () => !!RX };
  if (document.getElementById('card')) init(['#card', '#pane-brief', '#briefFull .bm-body']);
})(window);
