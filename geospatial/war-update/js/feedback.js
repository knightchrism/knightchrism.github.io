/* "Report a correction" button + panel for the Daily War Update globe.
   No network, no third-party services: Submit opens a mailto: to the corrections inbox with the reader's text and
   auto-filled context (selected card, data dates, page URL / camera view). Address shown as text with a copy button. */
(function () {
  'use strict';
  var TO = 'info@geoknightgis.com', MAX = 1800;
  var wrap = document.getElementById('mapwrap'); if (!wrap) return;
  var $ = function (id) { return document.getElementById(id); };

  var btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'fbBtn'; btn.className = 'fb-btn';
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-controls', 'fbDlg');
  btn.setAttribute('aria-label', 'Report a correction');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4 21V4m0 0h11l-1.6 3.5L15 11H4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
    '<span class="fb-long">Report a correction</span><span class="fb-short">Correction</span>';
  wrap.appendChild(btn);

  var dlg = document.createElement('div');
  dlg.id = 'fbDlg'; dlg.className = 'fb-modal'; dlg.hidden = true;
  dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'fbTitle');
  dlg.innerHTML = '<form class="fb-inner" id="fbForm" novalidate>' +
    '<div class="fb-head"><h2 id="fbTitle">Report a correction</h2><button type="button" class="fb-x" data-fb="close" aria-label="Close correction form">&times;</button></div>' +
    '<p class="fb-note">Corrections are reviewed and logged; sources welcome. This map is source-transparent: we show who claims what.</p>' +
    '<div class="fb-ctx" id="fbCtx" aria-live="polite"></div>' +
    '<label for="fbWhat">What&rsquo;s wrong? <b aria-hidden="true">*</b></label>' +
    '<textarea id="fbWhat" rows="4" required aria-required="true" maxlength="1200" placeholder="e.g. This village was retaken on Dec 8; the marker is 5 km off; the claim is attributed to the wrong side&hellip;"></textarea>' +
    '<div class="fb-err" id="fbErr" role="alert" hidden>Please describe what&rsquo;s wrong.</div>' +
    '<label for="fbSrc">Source link <span class="fb-opt">(optional)</span></label>' +
    '<input id="fbSrc" type="url" inputmode="url" placeholder="https://&hellip;" autocomplete="off">' +
    '<label for="fbWho">Your name or email <span class="fb-opt">(optional, if you want a reply)</span></label>' +
    '<input id="fbWho" type="text" autocomplete="email">' +
    '<div class="fb-actions"><button type="submit" class="fb-send">Open email to send</button><button type="button" class="fb-cancel" data-fb="close">Cancel</button></div>' +
    '<p class="fb-alt">No email app? Send it to <span class="fb-addr">' + TO + '</span> <button type="button" class="fb-copy" data-fb="copyaddr">Copy address</button> <button type="button" class="fb-copy" data-fb="copyall">Copy report</button> <span id="fbCopied" class="fb-copied" aria-live="polite"></span></p>' +
    '</form>';
  document.body.appendChild(dlg);

  var lastFocus = null, ctx = {};
  function rr() { try { var a = window.__app; if (a && a.viewer) a.viewer.scene.requestRender(); } catch (e) { /* no-op */ } }
  function hashParam(k) { try { return new URLSearchParams(location.hash.replace(/^#/, '')).get(k); } catch (e) { return null; } }
  function gather() {
    var o = { item: '', id: '', date: '', view: hashParam('view') || '', url: location.href, asof: '' };
    var card = $('card');
    if (card && !card.hidden) {
      var h2 = card.querySelector('h2'), cl = card.querySelector('.copylink[data-ev]');
      if (h2) { var t = h2.cloneNode(true); t.querySelectorAll('.kicker').forEach(function (k) { k.remove(); }); o.item = t.textContent.replace(/\s+/g, ' ').trim(); }
      if (cl) o.id = cl.getAttribute('data-ev');
      var m = card.querySelector('.meta'); if (m) o.meta = Array.prototype.map.call(m.children, function (c) { return c.textContent.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join(' · ').slice(0, 140);
    }
    try { var st = window.__app && window.__app.state; if (st && st.dates && st.dates.length) o.date = st.dates[st.idx] || ''; } catch (e) { /* no-op */ }
    if (!o.date) o.date = hashParam('date') || '';
    try { var f = window.__app && window.__app.front && window.__app.front(); var d = f && f.debug && f.debug(); if (d && d.meta && d.meta.as_of) o.asof = d.meta.as_of; } catch (e) { /* no-op */ }
    return o;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function renderCtx() {
    var h = '<b>Auto-filled:</b> ';
    h += ctx.item ? 'Item <span class="fb-v">' + esc(ctx.item) + '</span>' + (ctx.id ? ' <span class="fb-k">(' + esc(ctx.id) + ')</span>' : '') : '<span class="fb-k">No event or front segment selected &mdash; click one on the map first to attach it, or describe it below.</span>';
    h += '<br>Map date <span class="fb-v">' + esc(ctx.date || 'n/a') + '</span>' + (ctx.asof ? ' &middot; front line as of <span class="fb-v">' + esc(ctx.asof) + '</span>' : '') + ' &middot; page link and camera view included';
    $('fbCtx').innerHTML = h;
  }
  function subject() { return 'War globe correction: ' + (ctx.item ? ctx.item.slice(0, 70) + (ctx.id ? ' [' + ctx.id + ']' : '') : 'general'); }
  function body(what) {
    var src = $('fbSrc').value.trim(), who = $('fbWho').value.trim();
    var tail = '\n\n--- context (auto) ---\n' +
      'Item: ' + (ctx.item || 'none selected') + (ctx.id ? ' [' + ctx.id + ']' : '') + '\n' +
      (ctx.meta ? 'Card: ' + ctx.meta + '\n' : '') +
      'Map date: ' + (ctx.date || 'n/a') + (ctx.asof ? ' | Front line as of: ' + ctx.asof : '') + '\n' +
      (ctx.view ? 'Camera: ' + ctx.view + '\n' : '') + 'Page: ' + ctx.url;
    var head = 'What is wrong:\n' + what + '\n\nSource: ' + (src || '(none)') + '\nFrom: ' + (who || '(anonymous)');
    return { head: head, tail: tail };
  }
  function mailto(what) {
    var b = body(what), s = encodeURIComponent(subject()), pre = 'mailto:' + TO + '?subject=' + s + '&body=';
    var full = pre + encodeURIComponent(b.head + b.tail);
    if (full.length <= MAX) return full;
    var tail = b.tail.replace(/\nPage: .*$/, '\nPage: ' + location.origin + location.pathname);   // drop long hash first
    full = pre + encodeURIComponent(b.head + tail); if (full.length <= MAX) return full;
    var mk = function (w) { return pre + encodeURIComponent('What is wrong:\n' + w + ' [...trimmed; full text: use Copy report]\n\nSource: ' + ($('fbSrc').value.trim() || '(none)') + '\nFrom: ' + ($('fbWho').value.trim() || '(anonymous)') + tail); };
    var w = what; while (w.length > 40 && mk(w).length > MAX) w = w.slice(0, Math.floor(w.length * 0.85));
    return mk(w);
  }
  function focusables() { return Array.prototype.filter.call(dlg.querySelectorAll('button,input,textarea,a[href]'), function (e) { return !e.disabled && e.offsetParent !== null; }); }
  function open() {
    lastFocus = document.activeElement; ctx = gather(); renderCtx();
    $('fbErr').hidden = true; $('fbCopied').textContent = '';
    dlg.hidden = false; document.body.classList.add('fb-open'); btn.setAttribute('aria-expanded', 'true');
    setTimeout(function () { $('fbWhat').focus(); }, 0); rr();
  }
  function close() {
    dlg.hidden = true; document.body.classList.remove('fb-open'); btn.setAttribute('aria-expanded', 'false');
    if (lastFocus && lastFocus.focus) lastFocus.focus(); else btn.focus(); rr();
  }
  function copy(text) {
    var done = function () { $('fbCopied').textContent = 'Copied'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { $('fbCopied').textContent = 'Copy failed: select the text manually'; });
    else { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e) { /* no-op */ } t.remove(); }
  }
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', open);
  dlg.addEventListener('click', function (e) {
    if (e.target === dlg) { close(); return; }
    var a = e.target.closest && e.target.closest('[data-fb]'); if (!a) return;
    var k = a.getAttribute('data-fb');
    if (k === 'close') close();
    else if (k === 'copyaddr') copy(TO);
    else if (k === 'copyall') { var b = body($('fbWhat').value.trim() || '(not filled in)'); copy('To: ' + TO + '\nSubject: ' + subject() + '\n\n' + b.head + b.tail); }
  });
  $('fbForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var what = $('fbWhat').value.trim();
    if (!what) { $('fbErr').hidden = false; $('fbWhat').setAttribute('aria-invalid', 'true'); $('fbWhat').focus(); return; }
    $('fbWhat').removeAttribute('aria-invalid');
    var href = mailto(what), a = document.createElement('a');
    a.href = href; a.id = 'fbMailto'; a.hidden = true; var old = $('fbMailto'); if (old) old.remove(); dlg.appendChild(a);
    window.location.href = href;
  });
  dlg.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    var f = focusables(); if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  window.__fb = { open: open, close: close, mailto: function (w) { ctx = gather(); return mailto(w); } };
})();
