(() => {
  const DATA_URL = "/assets/data/map-catalog.json";
  const grid = document.getElementById("ig-grid");
  const empty = document.getElementById("ig-empty");
  const stats = document.getElementById("ig-stats");
  const hlWrap = document.getElementById("ig-highlights");
  const hlRow = document.getElementById("ig-highlights-row");
  const modal = document.getElementById("ig-modal");
  if (!grid) return;

  let posts = [];
  let view = [];          // posts in the current series filter
  let filter = null;      // series name or null for all
  let index = -1;         // index in view of the open post
  let lastFocus = null;

  const slug = (s) => String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

  const seriesList = () => {
    const seen = [];
    posts.forEach((p) => { if (p.series && !seen.includes(p.series)) seen.push(p.series); });
    return seen;
  };

  const renderStats = () => {
    const s = seriesList();
    stats.innerHTML = "";
    const li1 = el("li"); li1.innerHTML = "<b></b> "; li1.querySelector("b").textContent = posts.length;
    li1.append(posts.length === 1 ? "map" : "maps");
    stats.append(li1);
    if (s.length) {
      const li2 = el("li"); li2.innerHTML = "<b></b> "; li2.querySelector("b").textContent = s.length;
      li2.append(s.length === 1 ? "series" : "series");
      stats.append(li2);
    }
  };

  const renderHighlights = () => {
    const s = seriesList();
    hlRow.innerHTML = "";
    if (!s.length) { hlWrap.hidden = true; return; }
    hlWrap.hidden = false;
    const mk = (name, img, value) => {
      const b = el("button", "ig-hl");
      b.type = "button";
      b.dataset.series = value == null ? "" : value;
      b.setAttribute("aria-pressed", String((value == null && filter == null) || value === filter));
      const ring = el("span", "ig-hl-ring");
      const box = el("span", "ig-hl-img");
      const im = document.createElement("img");
      im.src = img || "/assets/img/logo-512.png";
      im.alt = "";
      im.loading = "lazy";
      im.decoding = "async";
      box.append(im); ring.append(box);
      b.append(ring, el("span", "ig-hl-label", name));
      b.addEventListener("click", () => {
        filter = (value == null || filter === value) ? null : value;
        renderHighlights();
        renderGrid();
      });
      return b;
    };
    hlRow.append(mk("All maps", "/assets/img/logo-512.png", null));
    s.forEach((name) => {
      const first = posts.find((p) => p.series === name && p.image);
      hlRow.append(mk(name, first && first.image, name));
    });
  };

  const renderGrid = () => {
    view = filter ? posts.filter((p) => p.series === filter) : posts.slice();
    grid.innerHTML = "";
    if (!posts.length) {
      grid.hidden = true;
      empty.hidden = false;
      return;
    }
    grid.hidden = false;
    empty.hidden = true;
    view.forEach((p, i) => {
      const b = el("button", "ig-tile");
      b.type = "button";
      b.dataset.id = p.id;
      b.setAttribute("aria-label", "Open post: " + p.title + (p.series ? " (" + p.series + ")" : ""));
      const im = document.createElement("img");
      if (/-thumb-800\.webp(\?|$)/.test(p.image)) {
        const u400 = p.image.replace("-thumb-800.webp", "-thumb-400.webp");
        const u640 = p.image.replace("-thumb-800.webp", "-thumb-640.webp");
        im.src = u400;
        im.srcset = u400 + " 400w, " + u640 + " 640w, " + p.image + " 800w";
        im.sizes = "(max-width: 640px) 33vw, 310px";
      } else {
        im.src = p.image;
      }
      im.width = 400;
      im.height = 400;
      im.alt = p.title;
      im.loading = i < 6 ? "eager" : "lazy";
      im.decoding = "async";
      const ov = el("span", "ig-tile-ov");
      ov.setAttribute("aria-hidden", "true");
      ov.append(el("span", "ig-tile-title", p.title));
      if (p.series) ov.append(el("span", "ig-tile-series", p.series));
      b.append(im, ov);
      b.addEventListener("click", () => openPost(i, b));
      grid.append(b);
    });
  };

  // ---- Post modal ----
  const mImg = document.getElementById("ig-post-img");
  const mTitle = document.getElementById("ig-post-title");
  const mSeries = document.getElementById("ig-post-series");
  const mCaption = document.getElementById("ig-post-caption");
  const mTags = document.getElementById("ig-post-tags");
  const mDate = document.getElementById("ig-post-date");
  const mView = document.getElementById("ig-view");
  const mShare = document.getElementById("ig-share");
  const mHowTo = document.getElementById("ig-howto");
  const mStatus = document.getElementById("ig-share-status");
  const prevBtn = document.getElementById("ig-prev");
  const nextBtn = document.getElementById("ig-next");

  const fmtDate = (d) => {
    if (!d) return "";
    const dt = new Date(d + "T00:00:00");
    if (isNaN(dt)) return d;
    return dt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  };

  const showPost = (i) => {
    const p = view[i];
    if (!p) return;
    index = i;
    mImg.src = p.image;
    mImg.alt = p.title;
    mTitle.textContent = p.title;
    mSeries.textContent = p.series || "";
    mCaption.textContent = p.caption || "";
    mTags.textContent = Array.isArray(p.tags) ? p.tags.join("  ") : "";
    mDate.textContent = fmtDate(p.date);
    if (p.link) { mView.hidden = false; mView.href = p.link; } else { mView.hidden = true; }
    zoomBtn.hidden = !(p.link || p.zoom);
    // Optional "How to" training link: shown only when the post defines howToUrl (same-site path).
    if (mHowTo) {
      if (p.howToUrl) { mHowTo.hidden = false; mHowTo.href = p.howToUrl; }
      else { mHowTo.hidden = true; mHowTo.removeAttribute("href"); }
    }
    prevBtn.hidden = view.length < 2;
    nextBtn.hidden = view.length < 2;
    mStatus.textContent = "";
    const hash = "#" + encodeURIComponent(p.id);
    if (location.hash !== hash) history.replaceState(null, "", hash);
  };

  const openPost = (i, trigger) => {
    if (!view[i]) return;
    lastFocus = trigger || document.activeElement;
    modal.hidden = false;
    document.body.classList.add("ig-lock");
    showPost(i);
    document.getElementById("ig-close").focus();
  };

  const closePost = () => {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("ig-lock");
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    const tile = lastFocus && document.contains(lastFocus) ? lastFocus : grid.querySelector(".ig-tile");
    if (tile) tile.focus();
  };

  const step = (d) => {
    if (modal.hidden || view.length < 2) return;
    showPost((index + d + view.length) % view.length);
  };

  // Deep-zoom viewer: "View map", the "Zoom in" button, or a click on the post image
  const zoomBtn = document.getElementById("ig-zoom-open");
  const openZoom = () => {
    const p = view[index];
    if (!p || !window.GKZoom) return false;
    window.GKZoom.open(p);
    return true;
  };
  zoomBtn.addEventListener("click", openZoom);
  mImg.addEventListener("click", openZoom);
  mView.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; // keep open-in-new-tab
    if (openZoom()) e.preventDefault();
  });

  document.getElementById("ig-close").addEventListener("click", closePost);
  modal.querySelector("[data-close]").addEventListener("click", closePost);
  prevBtn.addEventListener("click", () => step(-1));
  nextBtn.addEventListener("click", () => step(1));

  document.addEventListener("keydown", (e) => {
    if (modal.hidden) return;
    if (window.GKZoom && window.GKZoom.isOpen()) return;
    if (e.key === "Escape") { e.preventDefault(); closePost(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "Tab") {
      // keep focus inside the dialog
      const f = [...modal.querySelectorAll('a[href],button:not([hidden])')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // Swipe on the image
  let tx = null, ty = null;
  const media = document.getElementById("ig-post-media");
  media.addEventListener("touchstart", (e) => { const t = e.changedTouches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  media.addEventListener("touchend", (e) => {
    if (tx == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - tx, dy = t.clientY - ty;
    tx = ty = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  // Share: Web Share API, fallback to copying the link
  const postUrl = () => {
    const p = view[index];
    return "https://geoknightgis.com/map-catalog.html" + (p ? "#" + encodeURIComponent(p.id) : "");
  };
  const copyLink = async (url) => {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); return true; }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = url; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.append(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) { return false; }
  };
  mShare.addEventListener("click", async () => {
    const p = view[index];
    const url = postUrl();
    if (navigator.share) {
      try { await navigator.share({ title: (p ? p.title + " | " : "") + "GeoKnight GIS", url }); return; }
      catch (err) { if (err && err.name === "AbortError") return; }
    }
    mStatus.textContent = (await copyLink(url)) ? "Link copied" : "Copy this link: " + url;
  });

  // Deep links: map-catalog.html#post-id
  const openFromHash = () => {
    const id = decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();
    if (!id) { if (!modal.hidden) closePost(); return; }
    let i = view.findIndex((p) => p.id === id);
    if (i < 0 && posts.some((p) => p.id === id)) {
      filter = null; renderHighlights(); renderGrid();
      i = view.findIndex((p) => p.id === id);
    }
    if (i < 0) return;
    if (modal.hidden) openPost(i, grid.querySelector('.ig-tile[data-id="' + CSS.escape(id) + '"]'));
    else showPost(i);
  };
  window.addEventListener("hashchange", openFromHash);

  // Only allow same-site paths (e.g. "/training/floridas-airports/"); anything else is ignored.
  const safeHowTo = (u) => {
    const v = u ? String(u).trim() : "";
    return /^\/(?!\/)[A-Za-z0-9._~\/#?=&%-]*$/.test(v) ? v : "";
  };

  const normalize = (raw) => {
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.posts) ? raw.posts : []);
    return list.filter((p) => p && p.id && p.title && p.image).map((p) => ({
      id: slug(p.id), title: String(p.title), series: p.series ? String(p.series) : "",
      caption: p.caption ? String(p.caption) : "", tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      image: String(p.image), link: p.link ? String(p.link) : "", zoom: p.zoom ? String(p.zoom) : "", howToUrl: safeHowTo(p.howToUrl), date: p.date ? String(p.date) : ""
    }));
  };

  fetch(DATA_URL, { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((raw) => { posts = normalize(raw); })
    .catch(() => { posts = []; })
    .finally(() => {
      renderStats();
      renderHighlights();
      renderGrid();
      openFromHash();
    });
})();
