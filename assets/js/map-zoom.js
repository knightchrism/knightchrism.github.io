/* Map Catalog deep-zoom viewer (review/catalog-deep-zoom).
   Self-hosted, no dependencies. Reads a Deep Zoom (.dzi) descriptor and its WebP tiles,
   and only loads tiles for the part of the map on screen. Falls back to the 1600 image. */
window.GKZoom = (() => {
  let root = null, stage = null, tilesBox = null, lowImg = null, titleEl = null, noteEl = null;
  let opener = null, onCloseCb = null;
  const view = { w: 0, h: 0 };            // image size in full-resolution pixels
  const st = { s: 1, x: 0, y: 0 };        // scale (screen px per image px), top-left of image in stage px
  const MAX_MAG = 3;      // max magnification: 3 screen px per full-res image px (well past 1 image px per device px)
  let fit = 1, maxS = 1, dzi = null, level = 0, maxLevel = 0, tileSize = 512, tilesUrl = "";
  const cache = new Map();               // key -> img element
  let raf = 0, loadToken = 0, loadedLevel = -1;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  const build = () => {
    if (root) return;
    root = el("div", "gk-zoom");
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Map zoom viewer");
    const bar = el("div", "gk-zoom-bar");
    titleEl = el("p", "gk-zoom-title");
    const ctr = el("div", "gk-zoom-ctrls");
    const mk = (label, aria, fn) => { const b = el("button", "gk-zoom-btn", label); b.type = "button"; b.setAttribute("aria-label", aria); b.addEventListener("click", fn); return b; };
    ctr.append(
      mk("\u2212", "Zoom out", () => zoomBy(1 / 1.6)),
      mk("+", "Zoom in", () => zoomBy(1.6)),
      mk("Reset", "Reset zoom", () => reset())
    );
    const close = mk("\u00d7", "Close zoom viewer", () => close_());
    close.classList.add("gk-zoom-close");
    bar.append(titleEl, ctr, close);
    stage = el("div", "gk-zoom-stage");
    stage.tabIndex = 0;
    stage.setAttribute("aria-label", "Map. Drag to pan, scroll or pinch to zoom, or use the zoom buttons.");
    lowImg = document.createElement("img");
    lowImg.className = "gk-zoom-low";
    lowImg.alt = "";
    lowImg.draggable = false;
    tilesBox = el("div", "gk-zoom-tiles");
    noteEl = el("p", "gk-zoom-note");
    stage.append(lowImg, tilesBox, noteEl);
    root.append(bar, stage);
    document.body.append(root);
    bindInput();
    window.addEventListener("resize", () => { if (!root.hidden) { const c = center(); measure(); keepCenter(c); clamp(); draw(); } });
  };

  const measure = () => { view.w = stage.clientWidth; view.h = stage.clientHeight; fit = Math.min(view.w / img.w, view.h / img.h); maxS = dzi ? Math.max(MAX_MAG, fit * 2) : Math.max(fit * 4, 1.5, Math.min(MAX_MAG, 2)); };
  const img = { w: 1, h: 1 };

  const reset = () => {
    st.s = fit;
    st.x = (view.w - img.w * st.s) / 2;
    st.y = (view.h - img.h * st.s) / 2;
    draw();
  };
  const center = () => ({ ix: (view.w / 2 - st.x) / st.s, iy: (view.h / 2 - st.y) / st.s });
  const keepCenter = (c) => { st.x = view.w / 2 - c.ix * st.s; st.y = view.h / 2 - c.iy * st.s; };

  const clamp = () => {
    st.s = Math.min(maxS, Math.max(fit, st.s));
    const iw = img.w * st.s, ih = img.h * st.s;
    st.x = iw <= view.w ? (view.w - iw) / 2 : Math.min(0, Math.max(view.w - iw, st.x));
    st.y = ih <= view.h ? (view.h - ih) / 2 : Math.min(0, Math.max(view.h - ih, st.y));
  };

  const zoomAt = (px, py, factor) => {
    const ns = Math.min(maxS, Math.max(fit, st.s * factor));
    const k = ns / st.s;
    st.x = px - (px - st.x) * k;
    st.y = py - (py - st.y) * k;
    st.s = ns;
    clamp(); draw();
  };
  const zoomBy = (f) => zoomAt(view.w / 2, view.h / 2, f);

  const draw = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const t = "translate(" + st.x + "px," + st.y + "px) scale(" + st.s + ")";
      lowImg.style.transform = t;
      tilesBox.style.transform = t;
      if (dzi) updateTiles();
    });
  };

  // ---- tiles ----
  const levelSize = (L) => { const f = Math.pow(2, maxLevel - L); return { w: Math.max(1, Math.ceil(img.w / f)), h: Math.max(1, Math.ceil(img.h / f)) }; };

  const updateTiles = () => {
    // choose the level whose pixels are about one per screen pixel
    let L = maxLevel + Math.ceil(Math.log2(Math.min(1, st.s * (window.devicePixelRatio || 1))));
    L = Math.max(0, Math.min(maxLevel, L));
    if (L !== level) { level = L; tilesBox.innerHTML = ""; }
    const ls = levelSize(L);
    const f = img.w / ls.w;                 // full-res px per level px
    const x0 = Math.max(0, -st.x / st.s), y0 = Math.max(0, -st.y / st.s);
    const x1 = Math.min(img.w, (view.w - st.x) / st.s), y1 = Math.min(img.h, (view.h - st.y) / st.s);
    const c0 = Math.max(0, Math.floor(x0 / f / tileSize)), r0 = Math.max(0, Math.floor(y0 / f / tileSize));
    const c1 = Math.min(Math.ceil(ls.w / tileSize) - 1, Math.floor((x1 / f - 0.001) / tileSize));
    const r1 = Math.min(Math.ceil(ls.h / tileSize) - 1, Math.floor((y1 / f - 0.001) / tileSize));
    const want = new Set();
    for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
      const key = L + "/" + c + "_" + r;
      want.add(key);
      if (cache.has(key)) { const im = cache.get(key); if (im.parentNode !== tilesBox) tilesBox.append(im); continue; }
      const im = document.createElement("img");
      im.alt = ""; im.draggable = false; im.decoding = "async";
      im.className = "gk-zoom-tile";
      const tw = Math.min(tileSize, ls.w - c * tileSize), th = Math.min(tileSize, ls.h - r * tileSize);
      im.style.left = (c * tileSize * f) + "px";
      im.style.top = (r * tileSize * f) + "px";
      im.style.width = (tw * f + 0.5) + "px";
      im.style.height = (th * f + 0.5) + "px";
      im.addEventListener("load", () => { im.classList.add("is-loaded"); if (loadedLevel !== L) { loadedLevel = L; lowImg.classList.add("is-covered"); } });
      im.addEventListener("error", () => {
        const n = Number(im.dataset.retry || 0);
        if (n < 3) { im.dataset.retry = String(n + 1); const u = tilesUrl + key + ".webp"; setTimeout(() => { im.src = u + (u.includes("?") ? "&" : "?") + "retry=" + (n + 1); }, 600 * (n + 1)); }
      });
      im.src = tilesUrl + key + ".webp";
      im.dataset.k = key;
      cache.set(key, im);
      tilesBox.append(im);
    }
    [...tilesBox.children].forEach((ch) => { if (!want.has(ch.dataset.k)) ch.remove(); });
    // keep the cache bounded
    if (cache.size > 400) { for (const [k, im] of cache) { if (!want.has(k) && !im.parentNode) { cache.delete(k); if (cache.size <= 300) break; } } }
  };

  const parseDzi = (text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const image = doc.documentElement;
    const size = image && image.getElementsByTagName("Size")[0];
    if (!size || image.nodeName !== "Image") throw new Error("bad dzi");
    return { w: parseInt(size.getAttribute("Width"), 10), h: parseInt(size.getAttribute("Height"), 10), tile: parseInt(image.getAttribute("TileSize"), 10) || 512 };
  };

  // ---- input ----
  const pointers = new Map();
  let pinch = null, moved = false, lastTap = 0;
  const local = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  const bindInput = () => {
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = local(e);
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(p.x, p.y, Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0022)));
    }, { passive: false });

    stage.addEventListener("pointerdown", (e) => {
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      moved = false;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: st.s };
      }
      stage.classList.add("is-drag");
    });
    stage.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 1) {
        const dx = p.x - prev.x, dy = p.y - prev.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        st.x += dx; st.y += dy; clamp(); draw();
      } else if (pointers.size === 2 && pinch) {
        moved = true;
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const ns = Math.min(maxS, Math.max(fit, pinch.s * (d / pinch.d)));
        // pan with the midpoint too
        const pm = pinch.m || { x: mx, y: my };
        st.x += mx - pm.x; st.y += my - pm.y;
        pinch.m = { x: mx, y: my };
        zoomAt(mx, my, ns / st.s);
      }
    });
    const up = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!pointers.size) stage.classList.remove("is-drag");
      if (e.pointerType === "touch" && !moved && e.type === "pointerup") {
        const now = Date.now();
        if (now - lastTap < 320) { const p = local(e); zoomAt(p.x, p.y, st.s > fit * 1.5 ? fit / st.s : 2.5); }
        lastTap = now;
      }
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("dblclick", (e) => { const p = local(e); zoomAt(p.x, p.y, st.s > fit * 1.5 ? fit / st.s : 2.5); });

    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close_(); }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); e.stopPropagation(); zoomBy(1.6); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); e.stopPropagation(); zoomBy(1 / 1.6); }
      else if (e.key === "0") { e.preventDefault(); e.stopPropagation(); reset(); }
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault(); e.stopPropagation();
        const d = 80;
        if (e.key === "ArrowLeft") st.x += d; if (e.key === "ArrowRight") st.x -= d;
        if (e.key === "ArrowUp") st.y += d; if (e.key === "ArrowDown") st.y -= d;
        clamp(); draw();
      } else if (e.key === "Tab") {
        e.stopPropagation();
        const f = [...root.querySelectorAll("button,[tabindex='0']")];
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  };

  const open = (post, opts) => {
    build();
    opener = document.activeElement;
    onCloseCb = opts && opts.onClose;
    const token = ++loadToken;
    cache.clear(); tilesBox.innerHTML = ""; dzi = null; level = -1; loadedLevel = -1;
    lowImg.classList.remove("is-covered");
    titleEl.textContent = post.title || "";
    noteEl.textContent = "";
    lowImg.src = post.link || post.image;
    lowImg.style.width = ""; lowImg.style.height = "";
    root.hidden = false;
    document.body.classList.add("gk-zoom-open");
    const start = (w, h) => {
      if (token !== loadToken) return;
      img.w = w; img.h = h;
      lowImg.style.width = w + "px"; lowImg.style.height = h + "px";
      
      measure(); reset();
    };
    const fallback = () => {
      const done = () => start(lowImg.naturalWidth || 1600, lowImg.naturalHeight || 1070);
      if (lowImg.complete && lowImg.naturalWidth) done(); else lowImg.addEventListener("load", done, { once: true });
      noteEl.textContent = "";
    };
    if (post.zoom) {
      fetch(post.zoom, { cache: "no-cache" })
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
        .then((txt) => {
          if (token !== loadToken) return;
          const d = parseDzi(txt);
          dzi = d; tileSize = d.tile; maxLevel = Math.ceil(Math.log2(Math.max(d.w, d.h)));
          tilesUrl = post.zoom.replace(/\.dzi(\?.*)?$/, "_files/");
          start(d.w, d.h);
        })
        .catch(fallback);
    } else {
      fallback();
    }
    root.querySelector(".gk-zoom-close").focus();
  };

  const close_ = () => {
    if (!root || root.hidden) return;
    root.hidden = true;
    loadToken++;
    document.body.classList.remove("gk-zoom-open");
    cache.clear(); tilesBox.innerHTML = "";
    if (opener && document.contains(opener)) opener.focus();
    if (onCloseCb) onCloseCb();
  };

  return { open, close: close_, isOpen: () => !!root && !root.hidden };
})();
