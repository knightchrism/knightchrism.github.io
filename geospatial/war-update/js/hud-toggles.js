/* Hide / unhide arrows for the overlay boxes on the Daily War Update globe (same idea as the right-panel arrow in
   js/panel-toggle.js). Boxes: category filter chips (#filters), "Since yesterday" (#changes), Layers & legend
   (#viewopts), bottom event legend (#legend) and the front-line legend (#flLegend). Each box gets a small navy-and-gold
   arrow beside it; hiding a box fades it out and leaves a compact labelled handle (e.g. "Since yesterday <") where the
   box was, so it can be brought straight back. Every box starts shown on a fresh load; nothing is remembered.
   One-off popups (event card, front-line info, "Claimed by" / "Sectors" dropdowns, full brief) keep their own close
   buttons. Handles are placed from the live box positions, so they follow layout changes on desktop, tablet and phone.
   No data, no network. */
(function () {
  'use strict';
  var wrap = document.getElementById('mapwrap'); if (!wrap) return;
  var SVG = function (d) { return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
  var CHEV = { left: SVG('M10 3L5 8l5 5'), right: SVG('M6 3l5 5-5 5'), up: SVG('M3 10l5-5 5 5'), down: SVG('M3 6l5 5 5-5') };
  var OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };
  var GAP = 4, M = 4;

  // side: which side of the box the arrow sits on while the box is shown.
  // hide: arrow direction while shown (points the way the box goes). anchor: corner the handle keeps when hidden.
  var BOXES = [
    { id: 'filters',  label: 'Filters',           side: 'below', hide: 'up',    anchor: 'tl' },
    { id: 'changes',  label: 'Since yesterday',   side: 'left',  hide: 'right', anchor: 'tr' },
    { id: 'viewopts', label: 'Layers',            side: 'right', hide: 'left',  anchor: 'tl', anchorCompact: 'tr' },
    { id: 'legend',   label: 'Legend',            side: 'above-right', hide: 'down',  anchor: 'br' },
    { id: 'flLegend', label: 'Front-line legend', side: 'left',  hide: 'right', anchor: 'br' }
  ];
  var compactMQ = window.matchMedia('(max-width:860px), (max-height:520px)');
  // After a touch tap toggles a box, the button moves and the browser's follow-up click can land on whatever is now
  // under the finger (e.g. the "Layers & legend" button, which would expand the layers panel). Swallow that one click.
  var lastTouchToggle = 0;
  document.addEventListener('click', function (e) {
    if (lastTouchToggle && Date.now() - lastTouchToggle < 450) { lastTouchToggle = 0; e.preventDefault(); e.stopPropagation(); }
  }, true);
  var items = [];

  function visible(el) {
    if (!el || el.hidden) return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none') return false;
    var r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  BOXES.forEach(function (b) {
    var el = document.getElementById(b.id); if (!el) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'hudtab'; btn.id = 'hud-' + b.id;
    btn.setAttribute('data-hud', b.id); btn.setAttribute('aria-controls', b.id);
    btn.innerHTML = '<span class="hudtab-t"></span><span class="hudtab-a" aria-hidden="true"></span>';
    wrap.appendChild(btn);
    var it = { cfg: b, el: el, btn: btn, hidden: false };
    // Touch: keep the tap on the button. Don't let it reach the globe canvas / other overlays as a drag or sheet gesture,
    // and act on pointerup so a quick tap still counts when the finger drifts a few pixels (iOS then drops the click).
    ['touchstart', 'touchmove', 'pointerdown', 'mousedown'].forEach(function (ev) {
      btn.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
    });
    var ts = null;
    btn.addEventListener('pointerdown', function (e) { ts = (e.pointerType && e.pointerType !== 'mouse') ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; });
    btn.addEventListener('pointerup', function (e) {
      if (!ts || ts.id !== e.pointerId) return;
      var moved = Math.abs(e.clientX - ts.x) > 10 || Math.abs(e.clientY - ts.y) > 10; ts = null;
      if (moved) return;
      it.touchTap = Date.now();
      lastTouchToggle = Date.now();
      setHidden(it, !it.hidden);
    });
    btn.addEventListener('pointercancel', function () { ts = null; });
    btn.addEventListener('click', function (e) {
      // the synthesized click after a touch tap was already handled on pointerup
      if (it.touchTap && Date.now() - it.touchTap < 700) { it.touchTap = 0; e.preventDefault(); e.stopImmediatePropagation(); return; }
      setHidden(it, !it.hidden);
    });
    items.push(it);
  });

  function setHidden(it, hide) {
    it.hidden = hide;
    it.el.classList.toggle('hud-hidden', hide);
    if (hide) { it.el.setAttribute('aria-hidden', 'true'); it.el.setAttribute('inert', ''); }
    else { it.el.removeAttribute('aria-hidden'); it.el.removeAttribute('inert'); }
    layout();
    if (window.__boostRender) window.__boostRender(800);
  }

  function rect(el, wr) { var r = el.getBoundingClientRect(); return { l: r.left - wr.left, t: r.top - wr.top, r: r.right - wr.left, b: r.bottom - wr.top, w: r.width, h: r.height }; }
  function overlap(a, c) { return a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  var pending = false;
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(function () { pending = false; layout(); }); } }

  function layout() {
    var wr = wrap.getBoundingClientRect(), W = wr.width, H = wr.height;
    var obstacles = [];
    ['fbBtn', 'card', 'frontPop', 'pickMenu'].forEach(function (id) { var e = document.getElementById(id); if (visible(e)) obstacles.push(rect(e, wr)); });
    // Phone bottom sheet (brief panel) floats over the lower part of the map: keep every arrow/handle above it.
    var sheet = document.getElementById('panel');
    if (sheet && getComputedStyle(sheet).position === 'fixed') {
      var sr = rect(sheet, wr);
      if (sr.t < H && sr.b > 0 && sr.w > W * 0.8) obstacles.push({ l: 0, t: sr.t - 2, r: W, b: H + 50, w: W, h: H - sr.t });
    }
    ['.gk-home'].forEach(function (q) { var e = document.querySelector(q); if (visible(e)) obstacles.push(rect(e, wr)); });
    var shownBoxes = [];
    items.forEach(function (it) { if (!it.hidden && visible(it.el)) shownBoxes.push({ id: it.cfg.id, r: rect(it.el, wr) }); });
    var placed = [];

    items.forEach(function (it) {
      var b = it.cfg, btn = it.btn, el = it.el;
      // A box hidden by the app itself (e.g. legends on compact layouts, "Since yesterday" closed with its x) takes its arrow with it.
      var appVisible = it.hidden ? !el.hidden && getComputedStyle(el).display !== 'none' : visible(el);
      if (!it.hidden && !visible(el)) appVisible = false;
      if (it.hidden) {
        // while hidden the box keeps its layout slot (visibility:hidden), so measure it; if the app hid it, drop the handle
        var cs = getComputedStyle(el); appVisible = !el.hidden && cs.display !== 'none';
      }
      if (!appVisible) { btn.hidden = true; return; }
      btn.hidden = false;
      var r = rect(el, wr);

      var label = btn.querySelector('.hudtab-t'), arrow = btn.querySelector('.hudtab-a');
      btn.classList.toggle('is-handle', it.hidden);
      btn.setAttribute('aria-expanded', String(!it.hidden));
      var txt = (it.hidden ? 'Show ' : 'Hide ') + b.label.charAt(0).toLowerCase() + b.label.slice(1);
      if (b.id === 'changes' && /^Today/.test((el.innerText || '').trim())) txt = txt.replace('since yesterday', 'today');
      btn.setAttribute('aria-label', txt); btn.setAttribute('title', txt);
      label.textContent = it.hidden ? b.label : '';

      var compact = compactMQ.matches;
      var side = b.side;
      // Compact layouts: chips are one scrolling row with "Since yesterday" under it and "Layers & legend" top-right.
      if (compact && b.id === 'changes') side = r.l < W / 2 ? 'right' : 'left';
      if (compact && b.id === 'viewopts') side = 'below-right';
      if (compact && b.id === 'filters') side = (r.r - (btn.offsetWidth || 26) < (shownBoxes.filter(function (s) { return s.id === 'changes'; })[0] || { r: { r: 1e9 } }).r.r + GAP) ? 'below-changes' : 'below-right';
      var voOpen = compact && document.body.classList.contains('vo-open');
      var voBox = shownBoxes.filter(function (s) { return s.id === 'viewopts'; })[0];
      // Phone with "Layers & legend" expanded: the layers panel covers the right side from the top down to the legends.
      if (voOpen && voBox && b.id === 'filters') side = 'below-left';
      // Phone, default view: if the chip row ends far enough left of the "Layers & legend" button, put the filters arrow
      // right beside the chips (otherwise it stays stacked beside "Since yesterday").
      var phoneMQ = window.matchMedia('(max-width:700px)');
      if (compact && phoneMQ.matches && !voOpen && b.id === 'filters' && voBox && r.r + GAP + (btn.offsetWidth || 26) <= voBox.r.l - GAP) side = 'right-mid';
      var hideDir = b.hide;
      if (b.id === 'changes') hideDir = side === 'left' ? 'right' : 'left';
      if (compact && (b.id === 'filters' || b.id === 'viewopts')) hideDir = 'up';
      var dir = it.hidden ? OPP[hideDir] : hideDir;
      arrow.innerHTML = CHEV[dir];
      // label first or arrow first, so the arrow points outward
      var arrowFirst = it.hidden ? (dir === 'left' || dir === 'up') : false;
      if (arrowFirst) btn.insertBefore(arrow, label); else btn.appendChild(arrow);

      // measure
      btn.style.left = '0px'; btn.style.top = '0px';
      var bw = btn.offsetWidth, bh = btn.offsetHeight;
      var others = shownBoxes.filter(function (s) { return s.id !== b.id; }).map(function (s) { return s.r; });
      var solid = obstacles.concat(others);
      function fits(c) {
        if (c.l < M - 0.5 || c.t < M - 0.5 || c.r > W - M + 0.5 || c.b > H - M + 0.5) return false;
        return !solid.some(function (o) { return overlap(c, o); }) && !placed.some(function (o) { return overlap(c, o); });
      }
      function box(l, t) { return { l: l, t: t, r: l + bw, b: t + bh }; }
      var cands = [];
      if (!it.hidden) {
        var midT = r.t + Math.min(12, Math.max(0, (r.h - bh) / 2));
        var vmid = r.t + Math.max(0, (r.h - bh) / 2);
        if (side === 'below') cands.push(box(r.l, r.b + GAP), box(r.r + GAP, vmid), box(r.l, r.t - bh - GAP));
        else if (side === 'below-changes') { var cb = shownBoxes.filter(function (s) { return s.id === 'changes'; })[0]; if (cb && cb.r.r + GAP + bw <= W - M) cands.push(box(cb.r.r + GAP, cb.r.b - bh));
          if (cb) cands.push(box(cb.r.r + GAP, cb.r.t));
          cands.push(box(r.l, cb ? cb.r.b + GAP : r.b + GAP), box(r.l, r.b + GAP)); }
        else if (side === 'right-mid') cands.push(box(r.r + GAP, vmid), box(r.r + GAP, r.b + GAP));
        else if (side === 'below-left') cands.push(box(r.l, r.b + GAP), box(r.l, (voBox ? voBox.r.b : r.b) + GAP));
        else if (side === 'below-right') cands.push(box(r.r - bw, r.b + GAP), box(r.r + GAP, vmid), box(r.l, r.b + GAP));
        else if (side === 'above-right') cands.push(box(r.r - bw, r.t - bh - GAP), box(r.l, r.t - bh - GAP), box(r.r + GAP, r.t), box(r.l - bw - GAP, r.t));
        else if (side === 'left') cands.push(box(r.l - bw - GAP, midT), box(r.l, r.t - bh - GAP), box(r.r - bw, r.t - bh - GAP), box(r.l - bw - GAP, r.b + GAP), box(r.r + GAP, midT));
        else cands.push(box(r.r + GAP, midT), box(r.l - bw - GAP, midT), box(r.l, r.b + GAP), box(r.r - bw, r.b + GAP), box(r.r - bw, r.t - bh - GAP));
        if (compact && b.id === 'viewopts') {
          if (voOpen) {
            // expanded: arrow in the strip left of the layers panel, just under the chips
            var fl = shownBoxes.filter(function (s) { return s.id === 'filters'; })[0];
            var top0 = fl ? fl.r.b + GAP : r.t;
            cands = [box(r.l - bw - GAP, top0), box(r.l - bw - GAP, top0 + bh + GAP + 26 + GAP), box(r.l - bw - GAP, r.t), box(r.l, r.b + GAP)];
          }
        }
        if (compact && voOpen && b.id === 'legend') {
          // left of the event legend's text block is the front-line legend; put the arrow above the legends on the left strip
          cands = [box(M + 2, r.t - bh - GAP - 34), box(r.l, r.t - bh - GAP), box(M + 2, r.t - bh - GAP)];
          var flg = shownBoxes.filter(function (s) { return s.id === 'flLegend'; })[0];
          if (flg) cands.unshift(box(M + 2, Math.min(r.t, flg.r.t) - bh - GAP - bh - GAP));
        }
        if (compact && voOpen && b.id === 'flLegend') {
          cands = [box(r.l, r.t - bh - GAP), box(r.l, r.t - bh - GAP - bh - GAP), box(r.r + GAP, r.t), box(r.l - bw - GAP, r.t)];
        }
        if (b.id === 'viewopts' && !compact) { cands = [box(r.r + GAP, r.t + Math.min(6, Math.max(0, (r.h - bh) / 2)))];
          var ch = shownBoxes.filter(function (s) { return s.id === 'changes'; })[0];
          if (ch) cands.push(box(r.r + GAP, ch.r.b + GAP));
          cands.push(box(r.r + GAP, r.t - bh - GAP), box(r.l, r.t - bh - GAP)); }
      } else {
        var anchor = (compact && b.anchorCompact) ? b.anchorCompact : b.anchor;
        if (b.id === 'changes' && r.l < W / 2) anchor = 'tl';
        var hl, ht;
        if (anchor === 'tl') { hl = r.l; ht = r.t; }
        else if (anchor === 'tr') { hl = r.r - bw; ht = r.t; }
        else if (anchor === 'bl') { hl = r.l; ht = r.b - bh; }
        else { hl = r.r - bw; ht = r.b - bh; }
        if (b.id === 'legend') { hl = r.r - bw; ht = r.t - bh - GAP; }   // just above the legend's right end, clear of the attribution lines
        if (compact && b.id === 'flLegend') { hl = r.l; ht = r.t - bh - GAP; }
        if (compact && b.id === 'legend') { hl = r.r - bw; ht = r.t - bh - GAP; }
        cands.push(box(hl, ht), box(hl, ht - bh - GAP), box(hl, ht + bh + GAP), box(hl - bw - GAP, ht), box(hl + bw + GAP, ht));
      }
      var pick = null;
      for (var i = 0; i < cands.length && !pick; i++) if (fits(cands[i])) pick = cands[i];
      if (!pick) {
        pick = cands[0]; pick.l = clamp(pick.l, M, W - bw - M); pick.t = clamp(pick.t, M, H - bh - M);
        var sheetObs = obstacles.filter(function (o) { return o.l === 0 && o.r === W && o.b > H; })[0];
        if (sheetObs && pick.t + bh > sheetObs.t - GAP) pick.t = Math.max(M, sheetObs.t - GAP - bh);
        pick.r = pick.l + bw; pick.b = pick.t + bh;
      }
      var l = pick.l, t = pick.t;
      btn.style.left = Math.round(l) + 'px'; btn.style.top = Math.round(t) + 'px';
      placed.push(pick);
    });
  }

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule); ro.observe(wrap);
    items.forEach(function (it) { ro.observe(it.el); });
    ['fbBtn', 'card'].forEach(function (id) { var e = document.getElementById(id); if (e) ro.observe(e); });
    var sheetEl = document.getElementById('panel'); if (sheetEl) ro.observe(sheetEl);
  }
  if (window.MutationObserver) {
    var mo = new MutationObserver(schedule);
    items.forEach(function (it) { mo.observe(it.el, { attributes: true, attributeFilter: ['hidden', 'style', 'class'], childList: true }); });
    ['fbBtn', 'card', 'frontPop'].forEach(function (id) { var e = document.getElementById(id); if (e) mo.observe(e, { attributes: true, attributeFilter: ['hidden'] }); });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    var sheetEl2 = document.getElementById('panel'); if (sheetEl2) mo.observe(sheetEl2, { attributes: true, attributeFilter: ['style', 'class', 'data-h'] });
    mo.observe(wrap, { childList: true });
  }
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  window.addEventListener('load', schedule);
  layout();
  setTimeout(schedule, 1500);
})();
