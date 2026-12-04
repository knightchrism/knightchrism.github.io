/* Fills "data as of" dates on cards from each dashboard set's own metadata file. */
(function () {
  "use strict";
  var els = document.querySelectorAll("[data-asof]");
  if (!els.length) return;
  var cache = {};
  function label(meta) {
    var t = meta.asOfLabel || (meta.exportedAtLabel ? String(meta.exportedAtLabel).split(",")[0] : "") || meta.dataAsOf || "";
    return String(t).replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/, function (m) { return m.slice(0, 3); });
  }
  Array.prototype.forEach.call(els, function (el) {
    var url = el.getAttribute("data-asof");
    if (!cache[url]) cache[url] = fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    cache[url].then(function (meta) {
      var t = label(meta);
      if (t) el.textContent = (el.getAttribute("data-prefix") || "Data as of ") + t;
      if (meta.dataAsOf && el.tagName === "TIME") el.setAttribute("datetime", meta.dataAsOf);
    }).catch(function () { /* keep the static date */ });
  });
})();
