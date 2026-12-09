/* Keeps the map's top-left chip row and the "Since yesterday" box from overlapping.
   - Sets --flt-b (bottom of the chip row, viewport px) so the "Claimed by" / "Sectors" panels can sit under it in compact layouts.
   - If the "Since yesterday" box would overlap a chip at its CSS position, moves it just below the chip row.
   No data, no network. Safe to run before/after the chips are built (observers). */
(function () {
  'use strict';
  var f = document.getElementById('filters'), c = document.getElementById('changes'), w = document.getElementById('mapwrap');
  if (!f || !c || !w) return;
  var pending = false;
  function hit(a, b) { return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }
  function sync() {
    pending = false;
    c.style.removeProperty('top');                     // back to the stylesheet position, then test
    var fr = f.getBoundingClientRect();
    document.documentElement.style.setProperty('--flt-b', Math.round(fr.bottom) + 'px');
    if (c.hidden || !c.offsetParent) return;
    var cr = c.getBoundingClientRect(), bottom = 0, over = false, i, r, kids = f.children;
    for (i = 0; i < kids.length; i++) {
      r = kids[i].getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || kids[i].hidden) continue;
      if (kids[i].classList && kids[i].classList.contains('sgpanel')) continue;      // open dropdown panels are not chips
      if (r.bottom > bottom) bottom = r.bottom;
      if (hit(r, cr)) over = true;
    }
    if (over) c.style.top = Math.round(bottom - w.getBoundingClientRect().top + 6) + 'px';
  }
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(sync); } }
  if (window.ResizeObserver) { var ro = new ResizeObserver(schedule); ro.observe(f); ro.observe(c); ro.observe(w); }
  if (window.MutationObserver) {
    var mo = new MutationObserver(schedule);
    mo.observe(f, { childList: true });
    mo.observe(c, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  }
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  schedule();
})();
