/* Renders /data/oss-gis-feed.json. Filters are client-side.
   A category view can be linked with ?cat=<key> or #<key>. Search uses ?q=. */
(function () {
  "use strict";

  var DATA_URL = "/data/oss-gis-feed.json?v=20261229";
  var app = document.getElementById("oss-app");
  if (!app) return;

  var catalog = null;
  var state = { cat: "all", q: "" };
  var writing = false;

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value == null || value === false) return;
        if (key === "text") node.textContent = value;
        else node.setAttribute(key, value);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child == null || child === false) continue;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  function safeUrl(url) {
    if (typeof url !== "string") return "";
    try {
      var parsed = new URL(url, window.location.origin);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
    } catch (err) {
      return "";
    }
    return "";
  }

  function categoryByKey(key) {
    var list = catalog.categories || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i];
    }
    return null;
  }

  function knownCat(key) {
    return key === "all" || !!categoryByKey(key);
  }

  function readUrl() {
    var params = new URLSearchParams(window.location.search);
    var cat = (params.get("cat") || "").trim().toLowerCase();
    var q = params.get("q") || "";
    if (!params.has("cat") && window.location.hash.length > 1) {
      var hash = "";
      try {
        hash = decodeURIComponent(window.location.hash.slice(1)).trim();
      } catch (err) {
        hash = window.location.hash.slice(1).trim();
      }
      if (hash.indexOf("cat=") === 0) cat = hash.slice(4).trim().toLowerCase();
      else if (hash && hash.indexOf("=") === -1) cat = hash.toLowerCase();
    }
    if (!knownCat(cat)) cat = "all";
    return { cat: cat || "all", q: q };
  }

  function writeUrl() {
    var params = new URLSearchParams();
    if (state.cat && state.cat !== "all") params.set("cat", state.cat);
    if (state.q) params.set("q", state.q);
    var query = params.toString();
    var next = window.location.pathname + (query ? "?" + query : "");
    if (next === window.location.pathname + window.location.search && !window.location.hash) return;
    writing = true;
    window.history.replaceState(null, "", next);
    writing = false;
  }

  function haystack(item) {
    var cat = categoryByKey(item.category);
    var parts = [
      item.title || "",
      item.description || "",
      item.category || "",
      cat ? cat.label : "",
      item.credit && item.credit.maintainer ? item.credit.maintainer : "",
      item.credit && item.credit.license ? item.credit.license : ""
    ];
    (item.tags || []).forEach(function (tag) { parts.push(tag); });
    (item.links || []).forEach(function (link) { parts.push(link.label || ""); });
    return parts.join(" ").toLowerCase();
  }

  function matches(item) {
    if (state.cat !== "all" && item.category !== state.cat) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return haystack(item).indexOf(q) !== -1;
  }

  function renderCard(item) {
    var cat = categoryByKey(item.category);
    var links = el("div", { class: "oss-links" });
    (item.links || []).forEach(function (link) {
      var href = safeUrl(link.url);
      if (!href || !link.label) return;
      links.appendChild(el("a", {
        href: href,
        rel: "noopener noreferrer",
        target: "_blank"
      }, link.label));
    });
    var tags = el("ul", { class: "oss-tags" });
    (item.tags || []).forEach(function (tag) {
      tags.appendChild(el("li", { text: tag }));
    });
    var credit = item.credit || {};
    var meta = el("p", { class: "oss-meta" });
    meta.appendChild(el("b", { text: credit.maintainer || "Maintainer not listed" }));
    meta.appendChild(document.createTextNode(" · " + (credit.license || "License not listed")));
    return el("article", { class: "oss-card", id: "oss-" + item.id },
      el("p", { class: "oss-kicker", text: cat ? cat.label : item.category }),
      el("h3", { text: item.title || item.id }),
      el("p", { class: "oss-desc", text: item.description || "" }),
      tags.childNodes.length ? tags : null,
      links.childNodes.length ? links : null,
      meta
    );
  }

  function render() {
    var items = catalog.items || [];
    var categories = catalog.categories || [];
    var visible = items.filter(matches);
    app.setAttribute("aria-busy", "false");
    app.textContent = "";

    var search = el("div", { class: "oss-search" },
      el("label", { for: "oss-q", text: "Search" }),
      el("input", {
        id: "oss-q",
        type: "search",
        placeholder: "Name, task, or license",
        value: state.q,
        autocomplete: "off",
        enterkeyhint: "search"
      })
    );
    var count = el("p", {
      id: "oss-count",
      class: "oss-count",
      role: "status",
      "aria-live": "polite",
      text: "Showing " + visible.length + " of " + items.length
    });
    app.appendChild(el("div", { class: "oss-tools" }, search, count));

    var chips = el("div", { class: "oss-chips", role: "group", "aria-label": "Filter by category" });
    var counts = { all: items.length };
    items.forEach(function (item) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    function addChip(key, label, n) {
      var button = el("button", {
        type: "button",
        class: "oss-chip",
        "aria-pressed": state.cat === key ? "true" : "false",
        "data-cat": key
      });
      button.appendChild(document.createTextNode(label + " "));
      button.appendChild(el("b", { text: String(n) }));
      chips.appendChild(button);
    }
    addChip("all", "All", counts.all);
    categories.forEach(function (cat) {
      addChip(cat.key, cat.label, counts[cat.key] || 0);
    });
    app.appendChild(chips);

    var active = state.cat === "all" ? null : categoryByKey(state.cat);
    if (active && active.description) {
      app.appendChild(el("p", { class: "oss-catblurb", id: "oss-catblurb", text: active.description }));
    }

    if (!visible.length) {
      app.appendChild(el("p", {
        class: "oss-empty",
        text: "No projects match this filter. Clear the search or choose another category."
      }));
      bind();
      return;
    }

    var byCat = {};
    visible.forEach(function (item) {
      if (!byCat[item.category]) byCat[item.category] = [];
      byCat[item.category].push(item);
    });
    var order = categories.map(function (cat) { return cat.key; });
    order.forEach(function (key) {
      var groupItems = byCat[key];
      if (!groupItems || !groupItems.length) return;
      var cat = categoryByKey(key);
      var grid = el("div", { class: "oss-grid" });
      groupItems.sort(function (a, b) {
        return (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" });
      });
      groupItems.forEach(function (item) { grid.appendChild(renderCard(item)); });
      var heading = state.cat === "all" ? el("h2", { text: cat ? cat.label : key }) : null;
      app.appendChild(el("section", { class: "oss-group", "aria-labelledby": heading ? "oss-h-" + key : null },
        heading ? (heading.id = "oss-h-" + key, heading) : null,
        grid
      ));
    });
    bind();
  }

  function bind() {
    var input = document.getElementById("oss-q");
    if (input) {
      input.addEventListener("input", function () {
        state.q = input.value;
        writeUrl();
        var caret = input.selectionStart;
        render();
        var again = document.getElementById("oss-q");
        if (again) {
          again.focus();
          if (typeof caret === "number") {
            try { again.setSelectionRange(caret, caret); } catch (err) { /* search inputs can reject a range */ }
          }
        }
      });
    }
    var buttons = app.querySelectorAll(".oss-chip");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function (event) {
        state.cat = event.currentTarget.getAttribute("data-cat") || "all";
        writeUrl();
        render();
        var pressed = app.querySelector('.oss-chip[data-cat="' + state.cat + '"]');
        if (pressed) pressed.focus();
      });
    }
  }

  function fail(message) {
    app.setAttribute("aria-busy", "false");
    app.textContent = "";
    app.appendChild(el("p", { class: "oss-error", role: "alert", text: message }));
  }

  window.addEventListener("popstate", function () {
    if (writing || !catalog) return;
    state = readUrl();
    render();
  });

  fetch(DATA_URL, { headers: { "Accept": "application/json" } })
    .then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    })
    .then(function (data) {
      if (!data || !Array.isArray(data.items) || !Array.isArray(data.categories)) {
        throw new Error("The feed file is missing items or categories.");
      }
      catalog = data;
      state = readUrl();
      render();
    })
    .catch(function () {
      fail("The project list could not be loaded. You can open the data file directly at /data/oss-gis-feed.json.");
    });
})();
