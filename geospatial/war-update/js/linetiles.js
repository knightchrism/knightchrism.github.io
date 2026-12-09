/* GeoKnight GIS: vector lines drawn into an imagery layer (canvas tiles).
   Why: ground-clamped polyline geometry (GroundPolylinePrimitive / clampToGround entities) is rebuilt per terrain tile and can drop,
   clip or gap while tiles load, at tile seams and under vertical exaggeration. Lines drawn into imagery tiles drape on whatever terrain
   is there, are continuous by construction, and are hidden on the far side of the globe by the globe itself. Same-origin data only. */
(function (global) {
  'use strict';
  const C = Cesium;
  const R = 6378137, D2R = Math.PI / 180;
  const mx = (lon) => lon * D2R * R;
  const my = (lat) => R * Math.log(Math.tan(Math.PI / 4 + Math.max(-85.05, Math.min(85.05, lat)) * D2R / 2));
  const CHUNK = 48;

  // A set of polylines with one style function. parts: [{c: [[lon,lat],...], t: tier}]
  function makeSet(o) {
    const s = { id: o.id, minLevel: o.minLevel || 0, maxLevel: o.maxLevel == null ? 99 : o.maxLevel, style: o.style, clip: o.clip || null, dash: o.dash || null,
      chunk: (o.dash || o.fill) ? false : true, fill: !!o.fill, url: o.url || null, parse: o.parse || null, visible: o.visible !== false, chunks: null, loading: null, rect: o.rect || null };
    s.setParts = function (parts) {
      const out = [];
      parts.forEach((p) => {
        const c = p.c; if (!c || c.length < 2) return;
        const n = c.length, step = s.chunk ? CHUNK : n;
        for (let i = 0; i < n - 1; i += step) {
          const end = Math.min(n, i + step + 1), xy = new Float64Array((end - i) * 2);
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let k = i, j = 0; k < end; k++, j += 2) {
            const x = mx(c[k][0]), y = my(c[k][1]); xy[j] = x; xy[j + 1] = y;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
          out.push({ xy: xy, b: [x0, y0, x1, y1], t: p.t || 1, id: p.id });
        }
      });
      s.chunks = out;
    };
    // even-odd point-in-polygon over a fill set's rings: returns the part id or null
    s.inside = function (X, Y) {
      if (!s.chunks) return null;
      const hit = {};
      for (let i = 0, n = s.chunks.length; i < n; i++) {
        const ch = s.chunks[i], b = ch.b, xy = ch.xy;
        if (X < b[0] || X > b[2] || Y < b[1] || Y > b[3]) continue;
        let c = false;
        for (let k = 0, m = xy.length - 2; k < xy.length; m = k, k += 2) {
          if ((xy[k + 1] > Y) !== (xy[m + 1] > Y) && X < (xy[m] - xy[k]) * (Y - xy[k + 1]) / (xy[m + 1] - xy[k + 1]) + xy[k]) c = !c;
        }
        if (c) hit[ch.id] = !hit[ch.id];
      }
      const k = Object.keys(hit).find((id) => hit[id]); return k == null ? null : k;
    };
    // nearest chunk (mercator meters) within tol of (X,Y): returns {id, d} or null. Used for click picking, since imagery is not pickable.
    s.pickNear = function (X, Y, tol) {
      if (!s.chunks) return null;
      let best = null;
      for (let i = 0, n = s.chunks.length; i < n; i++) {
        const ch = s.chunks[i], b = ch.b;
        if (X < b[0] - tol || X > b[2] + tol || Y < b[1] - tol || Y > b[3] + tol) continue;
        const xy = ch.xy;
        for (let k = 0; k < xy.length - 2; k += 2) {
          const ax = xy[k] - X, ay = xy[k + 1] - Y, vx = xy[k + 2] - xy[k], vy = xy[k + 3] - xy[k + 1], l2 = vx * vx + vy * vy;
          let t = l2 ? -(ax * vx + ay * vy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(ax + t * vx, ay + t * vy);
          if (d <= tol && (!best || d < best.d)) best = { id: ch.id, d: d };
        }
      }
      return best;
    };
    s.ensure = function () {
      if (s.chunks) return Promise.resolve();
      if (!s.url) { s.setParts([]); return Promise.resolve(); }
      if (!s.loading) s.loading = fetch(s.url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + s.url); return r.json(); }).then((gj) => { s.setParts(s.parse ? s.parse(gj) : lonLatParts(gj)); });
      return s.loading;
    };
    return s;
  }
  function lonLatParts(gj) {
    const out = [];
    (gj.features || []).forEach((f) => {
      const g = f.geometry; if (!g) return;
      const t = (f.properties && f.properties.t) || 1;
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      lines.forEach((c) => out.push({ c: c, t: t }));
    });
    return out;
  }

  function Provider(o) {
    this.sets = o.sets;
    this.tilingScheme = new C.WebMercatorTilingScheme();
    this.rectangle = this.tilingScheme.rectangle;
    this.tileWidth = this.tileHeight = o.tileSize || 512;
    this.minimumLevel = 0;
    this.maximumLevel = o.maxLevel || 15;
    this.tileDiscardPolicy = undefined;
    this.errorEvent = new C.Event();
    this.credit = o.credit ? new C.Credit(o.credit, true) : undefined;
    this.hasAlphaChannel = true;
    this.ready = true;
    this.readyEvent = new C.Event();
    this.proxy = undefined;
    this.drawn = 0; this.failed = 0;
    this.viewer = o.viewer || null;
  }
  // Screen pixels per tile texel at the tile centre. Cesium shows a tile at roughly 1-3 screen px per texel (it depends on
  // maximumScreenSpaceError and where the level switches), so widths are given in screen px and divided by this.
  Provider.prototype.pxPerTexel = function (rect, W) {
    try {
      const v = this.viewer, cam = v.camera, sc = v.scene;
      const lon = ((rect.west + rect.east) / 2) / R, lat = 2 * Math.atan(Math.exp(((rect.south + rect.north) / 2) / R)) - Math.PI / 2;
      const c = C.Cartesian3.fromRadians(lon, lat, 0);
      const d = Math.max(50, C.Cartesian3.distance(cam.positionWC, c));
      const fovy = (cam.frustum && cam.frustum.fovy) || 1;
      const pxPerM = sc.canvas.clientHeight / (2 * d * Math.tan(fovy / 2));
      const mPerTexel = (rect.east - rect.west) / W * Math.cos(lat);
      return Math.max(0.5, Math.min(6, pxPerM * mPerTexel));
    } catch (e) { return 2; }
  };
  Provider.prototype.getTileCredits = function () { return undefined; };
  Provider.prototype.pickFeatures = function () { return undefined; };
  Provider.prototype.requestImage = function (x, y, level) {
    const self = this, W = this.tileWidth;
    const rect = this.tilingScheme.tileXYToNativeRectangle(x, y, level);   // meters: west, south, east, north
    const active = this.sets.filter((s) => s.visible && level >= s.minLevel && level <= s.maxLevel && (!s.clip || clipTouches(s.clip, rect)));
    return Promise.all(active.map((s) => s.ensure())).then(function () {
      const cv = document.createElement('canvas'); cv.width = cv.height = W;
      const g = cv.getContext('2d');
      const kx = W / (rect.east - rect.west), ky = W / (rect.north - rect.south);
      const tx = (X) => (X - rect.west) * kx, ty = (Y) => (rect.north - Y) * ky;
      g.lineJoin = 'round'; g.lineCap = 'round';
      const k = self.pxPerTexel(rect, W);                       // screen px per texel
      active.forEach(function (s) {
        const st0 = s.style(level); if (!st0) return;
        const st = Object.assign({}, st0, { width: Math.max(0.6, st0.width / k), dash: st0.dash ? st0.dash.map((x) => x / k) : st0.dash });
        const pad = (st.width + 2) / kx;                       // meters
        const wx0 = rect.west - pad, wy0 = rect.south - pad, wx1 = rect.east + pad, wy1 = rect.north + pad;
        g.save();
        if (s.clip) applyClip(g, s.clip, tx, ty, W);
        g.lineWidth = st.width; g.strokeStyle = st.color; g.setLineDash(st.dash || []);
        const vis = [];
        for (let i = 0, n = s.chunks.length; i < n; i++) {
          const b = s.chunks[i].b;
          if (b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1) continue;
          vis.push(s.chunks[i]);
        }
        if (vis.length && s.fill) {                              // polygon set: each part is a closed ring; even-odd keeps holes open
          g.beginPath();
          for (let i = 0; i < vis.length; i++) { const xy = vis[i].xy; g.moveTo(tx(xy[0]), ty(xy[1])); for (let k = 2; k < xy.length; k += 2) g.lineTo(tx(xy[k]), ty(xy[k + 1])); g.closePath(); }
          if (st.fill) { g.fillStyle = st.fill; g.fill('evenodd'); }
          if (st.width && st.color) g.stroke();
        } else if (vis.length) {
          if (st.casing) { g.save(); g.lineWidth = st.width + (st.casing.extra || 0); g.strokeStyle = st.casing.color; g.setLineDash([]); strokeChunks(g, vis, tx, ty); g.restore(); }
          strokeChunks(g, vis, tx, ty);
        }
        g.restore();
      });
      self.drawn++;
      return cv;
    }).catch(function (e) { self.failed++; console.warn('line tile failed', e); const cv = document.createElement('canvas'); cv.width = cv.height = W; return cv; });
  };
  function strokeChunks(g, chs, tx, ty) {
    g.beginPath();
    for (let i = 0; i < chs.length; i++) {
      const xy = chs[i].xy; g.moveTo(tx(xy[0]), ty(xy[1]));
      for (let k = 2; k < xy.length; k += 2) g.lineTo(tx(xy[k]), ty(xy[k + 1]));
    }
    g.stroke();
  }
  function llRect(r) { return { west: mx(r[0]), south: my(r[1]), east: mx(r[2]), north: my(r[3]) }; }
  function clipTouches(clip, rect) {
    if (!clip.inside) return true;                                        // "outside" clips always touch
    return clip.inside.some((r) => { const m = llRect(r); return !(m.east < rect.west || m.west > rect.east || m.north < rect.south || m.south > rect.north); });
  }
  function applyClip(g, clip, tx, ty, W) {
    g.beginPath();
    if (clip.inside) clip.inside.forEach((r) => { const m = llRect(r); g.rect(tx(m.west), ty(m.north), tx(m.east) - tx(m.west), ty(m.south) - ty(m.north)); });
    if (clip.outside) {
      g.rect(-64, -64, W + 128, W + 128);
      clip.outside.forEach((r) => { const m = llRect(r); g.rect(tx(m.west), ty(m.north), tx(m.east) - tx(m.west), ty(m.south) - ty(m.north)); });
      g.clip('evenodd'); return;
    }
    g.clip();
  }

  function addLayer(viewer, sets, opts) {
    opts = opts || {};
    const provider = new Provider({ viewer: viewer, sets: sets, credit: opts.credit, maxLevel: opts.maxLevel, tileSize: opts.tileSize });
    const layer = new C.ImageryLayer(provider, { alpha: opts.alpha == null ? 1 : opts.alpha });
    viewer.imageryLayers.add(layer);
    return { layer: layer, provider: provider, sets: sets };
  }

    global.WarLines = { mx: mx, my: my, makeSet: makeSet, addLayer: addLayer, lonLatParts: lonLatParts, Provider: Provider };
})(window);
