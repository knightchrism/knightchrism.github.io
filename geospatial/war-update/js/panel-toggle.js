/* Collapsible right-side brief & events panel (Daily War Update globe).
   Desktop side-by-side layout only (wider than 860 px). Always starts OPEN on a fresh page load; the state is not
   remembered. The arrow tab on the panel's left border hides the panel; when hidden it stays docked at the right
   edge to bring the panel back. Below 861 px the page stacks the panel under the map (or as a bottom sheet on
   phones), so the tab is hidden there and the panel is never collapsed. No data, no network. */
(function () {
  'use strict';
  var main = document.getElementById('main'), panel = document.getElementById('panel'), btn = document.getElementById('panelToggle');
  if (!main || !panel || !btn) return;
  var wide = window.matchMedia('(min-width:861px)');
  var collapsed = false;

  function apply() {
    var hide = collapsed && wide.matches;
    main.classList.toggle('panel-collapsed', hide);
    btn.setAttribute('aria-expanded', String(!hide));
    var label = hide ? 'Show brief & events' : 'Hide brief & events';
    btn.setAttribute('aria-label', label); btn.setAttribute('title', label);
    if (hide) { panel.setAttribute('aria-hidden', 'true'); panel.setAttribute('inert', ''); }
    else { panel.removeAttribute('aria-hidden'); panel.removeAttribute('inert'); }
  }
  function kick() {
    // Cesium watches its container itself; the extra resize events let window-resize listeners follow the slide.
    [0, 150, 320].forEach(function (ms) { setTimeout(function () {
      window.dispatchEvent(new Event('resize'));
      if (window.__boostRender) window.__boostRender(600);
    }, ms); });
  }
  btn.addEventListener('click', function () { collapsed = !collapsed; apply(); kick(); });
  // Follow the slide frame by frame while the panel animates (matters on slow devices).
  if (window.ResizeObserver) new ResizeObserver(function () { if (window.__boostRender) window.__boostRender(300); }).observe(panel);
  panel.addEventListener('transitionend', function (e) { if (e.target === panel) kick(); });
  if (wide.addEventListener) wide.addEventListener('change', apply); else if (wide.addListener) wide.addListener(apply);
  apply();
})();
