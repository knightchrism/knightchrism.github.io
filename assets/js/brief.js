/* GeoKnight GIS research-brief layout helpers for /analytics/* pages.
   Fills the dated header, jump links, figure source captions, sidebar sources,
   related dashboards and footer columns from each set's own metadata file. */
(function () {
  "use strict";
  var body = document.body;
  if (!body || !body.classList.contains("brief")) return;

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function safeUrl(u) { return /^https?:\/\//i.test(String(u || "")) ? String(u) : ""; }

  function dateLabel(meta) {
    if (meta.asOfLabel) return String(meta.asOfLabel);
    if (meta.exportedAtLabel) return String(meta.exportedAtLabel).split(",")[0];
    return meta.dataAsOf ? String(meta.dataAsOf) : "";
  }
  function isoFrom(label, meta) {
    if (meta.dataAsOf && /^\d{4}-\d{2}-\d{2}/.test(meta.dataAsOf)) return String(meta.dataAsOf).slice(0, 10);
    var m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(label || "");
    if (!m) return "";
    var mi = MONTHS.indexOf(m[2]);
    if (mi < 0) return "";
    return m[3] + "-" + String(mi + 1).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0");
  }

  // Jump links from the page's own sections.
  function buildJump() {
    var nav = q("#brief-jump");
    if (!nav) return;
    var items = [];
    var f = q("#findings-h");
    if (f) items.push(["#findings-h", "Key findings"]);
    qa(".brief-main .fig[id]").forEach(function (s) {
      if (s.hasAttribute("data-nojump")) return;
      items.push(["#" + s.id, s.getAttribute("data-jump") || (q(".fig-tag", s) ? q(".fig-tag", s).textContent : "")]);
    });
    if (q("#data-notes")) items.push(["#data-notes", "Data notes"]);
    items = items.filter(function (i) { return i[1]; });
    if (items.length < 2) return;
    q(".wrap", nav).innerHTML = '<span class="brief-jump-l">Jump to</span>' +
      items.map(function (i) { return '<a href="' + esc(i[0]) + '">' + esc(i[1]) + "</a>"; }).join("");
    nav.hidden = false;
  }

  // Footer "Sources:" line written by the set's own renderFooter().
  function footerSources() {
    var out = "";
    qa("#site-footer p").forEach(function (p) {
      var t = p.textContent.trim();
      if (!out && /^Sources?:/.test(t)) out = t.replace(/^Sources?:\s*/, "").replace(/\.\s*Basemap.*$/, "").replace(/\.$/, "");
    });
    return out;
  }

  function pickSources(meta) {
    var list = Array.isArray(meta.sources) ? meta.sources.filter(function (s) { return s && typeof s === "object" && s.name; }) : [];
    var want = (body.getAttribute("data-sources") || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    if (!want.length) return { list: list, all: true };
    return {
      list: list.filter(function (s, i) { return want.indexOf(String(s.id || s.key || "")) >= 0 || want.indexOf(String(i)) >= 0; }),
      all: false
    };
  }

  function fill(meta) {
    var label = dateLabel(meta);
    var iso = isoFrom(label, meta);
    var d = q("#brief-date");
    if (d && label) d.innerHTML = "Data as of " + (iso ? '<time datetime="' + esc(iso) + '">' + esc(label) + "</time>" : esc(label));

    var picked = pickSources(meta);
    var names = (!picked.all && picked.list.length) ? picked.list.map(function (s) { return s.name; }).join("; ") : "";

    function captions() {
      var src = names || footerSources() || meta.sourcesShort || "";
      if (!src) return false;
      qa(".fig-src[data-fig-src]").forEach(function (p) {
        p.innerHTML = "<b>Source</b>" + esc(src) + ". Analysis by GeoKnight GIS" + (label ? ", data as of " + esc(label) : "") + ".";
      });
      return true;
    }

    var side = q("#brief-sources");
    function sidebar() {
      if (!side) return;
      var html = "";
      var list = picked.list;
      if (list.length && (picked.all ? list.length <= 6 : true) && !body.hasAttribute("data-footer-sources")) {
        html = list.map(function (s) {
          var u = safeUrl(s.url);
          var t = u ? '<a href="' + esc(u) + '" rel="noopener noreferrer">' + esc(s.name) + "</a>" : esc(s.name);
          var r = s.retrieved ? "Retrieved " + esc(s.retrieved) : (s.vintage ? esc(s.vintage) : "");
          return '<p class="side-src">' + t + (r ? "<span>" + r + "</span>" : "") + "</p>";
        }).join("");
      } else {
        var fs = footerSources() || meta.sourcesShort || "";
        if (fs) html = '<p class="side-src">' + esc(fs) + "</p>";
      }
      if (html) {
        q(".side-list", side).innerHTML = html;
        side.hidden = false;
      }
    }

    // Footer is written by common.js; wait for it, then add columns and captions.
    var foot = q("#site-footer");
    var done = false;
    function onFooter() {
      if (done || !foot || !foot.firstElementChild) return false;
      done = true;
      captions();
      sidebar();
      decorateFooter(foot);
      return true;
    }
    if (!onFooter() && foot && "MutationObserver" in window) {
      var mo = new MutationObserver(function () { if (onFooter()) mo.disconnect(); });
      mo.observe(foot, { childList: true });
      setTimeout(function () { if (!done) { captions(); sidebar(); } }, 4000);
    } else if (!foot) { captions(); sidebar(); }

    buildRelated(label);
  }

  function decorateFooter(foot) {
    var wrap = q(".wrap", foot) || foot;
    if (q(".brief-foot-grid", wrap)) return;
    var setLinks = q(".foot-links", wrap);
    var setCol = "";
    if (setLinks) {
      setCol = '<nav class="foot-col" aria-label="Analytics"><p class="foot-h">Analytics</p>' +
        qa("a", setLinks).filter(function (a) { return !/geoknightgis\.com\/?$/.test(a.getAttribute("href") || ""); })
          .map(function (a) { return '<a href="' + esc(a.getAttribute("href")) + '">' + esc(a.textContent) + "</a>"; }).join("") + "</nav>";
      setLinks.parentNode.removeChild(setLinks);
    }
    var grid = document.createElement("div");
    grid.className = "brief-foot-grid";
    grid.innerHTML =
      '<div class="foot-brand"><a class="brand" href="https://geoknightgis.com/"><img class="brand-logo" src="/assets/img/logo-mark-light.svg" alt="" width="32" height="40"> GeoKnight <b>GIS</b></a>' +
      "<p>Custom analytics, visualization and maps · Jacksonville, FL · Serving clients anywhere</p>\n<img class='foot-seal' src='/assets/brand/grok-seal-wax.webp' alt='Created with Grok — GeoKnight GIS seal' width='480' height='480' loading='lazy' decoding='async'></div>" +
      setCol +
      '<nav class="foot-col" aria-label="Company"><p class="foot-h">Company</p><a href="/work.html">Work</a><a href="/about.html">About</a><a href="/services.html">Services</a><a href="/partner.html">Partner with us</a><a href="/contact.html">Contact</a></nav>' +
      '<nav class="foot-col" aria-label="Legal"><p class="foot-h">Legal</p><a href="/privacy.html">Privacy</a><a href="/security.html">Data security</a><a href="/terms/">Terms</a><a href="/accessibility.html">Accessibility</a></nav>';
    wrap.insertBefore(grid, wrap.firstChild);
  }

  // Related: the set's other dashboards, from the nav renderHeader() builds.
  function buildRelated(label) {
    var box = q("#brief-related");
    if (!box || body.hasAttribute("data-index")) return;
    var nav = q(".nav nav");
    function make() {
      var here = (location.pathname.split("/").pop() || "index.html");
      var links = qa("a", nav).filter(function (a) {
        var h = a.getAttribute("href") || "";
        return /^[a-z0-9-]+\.html$/.test(h) && h !== here && h !== "index.html";
      }).slice(0, 3);
      if (!links.length) return false;
      q(".side-list", box).innerHTML = links.map(function (a) {
        return '<a class="rel" href="' + esc(a.getAttribute("href")) + '"><span class="rel-bar"><b>Dashboard</b>' +
          (label ? "<i>" + esc(label) + "</i>" : "") + '</span><span class="rel-t">' + esc(a.textContent) +
          '</span><span class="rel-go">Read more →</span></a>';
      }).join("");
      box.hidden = false;
      return true;
    }
    if (!nav) return;
    if (!make() && "MutationObserver" in window) {
      var mo = new MutationObserver(function () { if (make()) mo.disconnect(); });
      mo.observe(nav, { childList: true });
    }
  }

  buildJump();
  var metaUrl = body.getAttribute("data-meta") || "data/meta.json";
  fetch(metaUrl, { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(fill)
    .catch(function () { /* page still works without the brief extras */ });
})();
