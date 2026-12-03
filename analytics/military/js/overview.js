(async function () {
  renderHeader("overview");
  try {
    const [meta, events, gi, giMeta, kdeIndex, ucdp] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/events.geojson"),
      fetchJSON("data/analysis/gi_star_hex.geojson"),
      fetchJSON("data/analysis/gi_star_meta.json"),
      fetchJSON("data/analysis/kde_index.json"),
      fetchJSON("data/analysis/ucdp_model.json")
    ]);
    const features = events.features || [];
    await fontsReady();
    renderFooter(meta, "Wikidata, Copernicus DEM, ESA WorldCover, UCDP GED");
    const hot = (giMeta.classCounts || {}).hot || 0, cold = (giMeta.classCounts || {}).cold || 0;

    setKpi("kpi-events", fmt(features.length));
    setKpi("kpi-hot", fmt(hot));
    setKpi("kpi-ucdp", pct(ucdp.matchShare));

    /* ---------- map ---------- */
    const map = makeMap("map", meta, { center: [35, 25], zoom: 1.6 });
    const kdeDecades = [1960, 1970, 1980, 1990, 2000, 2010, 2020];
    const kdeData = {};

    map.on("load", async () => {
      map.addSource("gi", { type: "geojson", data: gi });
      map.addLayer({
        id: "gi-fill", type: "fill", source: "gi",
        paint: {
          "fill-color": ["match", ["get", "class"], "hot", "#c9a227", "cold", "#6ab0ee", "rgba(255,255,255,0)"],
          "fill-opacity": ["match", ["get", "class"], "hot", 0.75, "cold", 0.55, 0],
          "fill-outline-color": ["match", ["get", "class"], "hot", "#ffffff", "cold", "#ffffff", "rgba(0,0,0,0)"]
        }
      });
      map.addSource("kde", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "kde-fill", type: "fill", source: "kde", layout: { visibility: "none" },
        paint: {
          "fill-color": ["interpolate", ["linear"], ["get", "level"], 0, "rgba(201,162,39,0.12)", 1, "rgba(201,162,39,0.8)"],
          "fill-opacity": 0.8, "fill-outline-color": "rgba(201,162,39,.5)"
        }
      });
      map.addSource("events", { type: "geojson", data: { type: "FeatureCollection", features }, cluster: true, clusterMaxZoom: 7, clusterRadius: 42 });
      map.addLayer({
        id: "clusters", type: "circle", source: "events", filter: ["has", "point_count"], layout: { visibility: "none" },
        paint: {
          "circle-color": "#c9a227", "circle-opacity": 0.9,
          "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 100, 24, 400, 30],
          "circle-stroke-width": 1.5, "circle-stroke-color": "#0b1f3a"
        }
      });
      map.addLayer({
        id: "cluster-count", type: "symbol", source: "events", filter: ["has", "point_count"], layout: { visibility: "none", "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#0b1f3a" }
      });
      map.addLayer({
        id: "points", type: "circle", source: "events", filter: ["!", ["has", "point_count"]], layout: { visibility: "none" },
        paint: { "circle-color": "#c9a227", "circle-radius": 5, "circle-stroke-width": 1, "circle-stroke-color": "#0b1f3a" }
      });
      setDecade(2010);
      for (const d of kdeDecades) kdeData[d] = await fetchJSON("data/analysis/kde_" + d + ".geojson");
      setDecade(Number($("kde-decade").value));

      map.on("click", "gi-fill", (e) => {
        const p = e.features[0].properties;
        if (p.class === "not significant") return;
        new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat)
          .setHTML(`<strong>${p.class === "hot" ? "Unusually many events" : "Unusually few events"}</strong><div>${fmt(p.count)} events in this hex</div>`).addTo(map);
      });
      map.on("click", "clusters", (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0];
        map.getSource("events").getClusterExpansionZoom(f.properties.cluster_id).then((zoom) => map.easeTo({ center: f.geometry.coordinates, zoom }));
      });
      map.on("click", "points", (e) => {
        const p = e.features[0].properties;
        new maplibregl.Popup({ closeButton: false, maxWidth: "260px" }).setLngLat(e.features[0].geometry.coordinates)
          .setHTML(`<strong>${escapeHtml(p.name || "Event")}</strong><div>${escapeHtml(p.start || "")}${p.type ? " · " + escapeHtml(p.type) : ""}</div>`).addTo(map);
      });
      ["clusters", "points"].forEach((l) => {
        map.on("mouseenter", l, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", l, () => { map.getCanvas().style.cursor = ""; });
      });
    });

    const L = {
      hotspots: {
        headline: fmt(hot) + " areas have unusually many events",
        sub: "Gold areas have more events than their surroundings would suggest. Blue areas have fewer. Click a colored area for its count.",
        legend: `<li><i style="background:#c9a227"></i>Unusually many events (${fmt(hot)} areas)</li><li><i style="background:#6ab0ee"></i>Unusually few events (${fmt(cold)} areas)</li>`,
        n: "n = " + fmt(giMeta.nEvents) + " events. This counts events, not casualties.",
        method: `<p>${escapeHtml(giMeta.method)}</p><p>${fmt(giMeta.nOccupied)} of ${fmt(giMeta.nHexes)} hexes contain at least one event.</p>`
      },
      kde: {
        headline: "Where events are found shifts from decade to decade",
        sub: "Darker gold means more events nearby. Press Play, or drag the slider, to step through the decades.",
        legend: `<li><i class="ramp" style="background:linear-gradient(90deg,rgba(201,162,39,.15),#c9a227)"></i>Fewer events nearby → more events nearby</li>`,
        n: "",
        method: `<p>${escapeHtml(kdeIndex.method)}</p>`
      },
      points: {
        headline: "Every event in the extract, one dot each",
        sub: "Numbered circles group nearby events. Zoom in or click a circle to separate them, then click a dot for its name and date.",
        legend: `<li><i class="dot" style="background:#c9a227"></i>One event</li><li><i class="dot" style="background:#c9a227;width:22px;height:22px"></i>A group of nearby events</li>`,
        n: "n = " + fmt(features.length) + " events.",
        method: `<p>Each point is one event from the extract. Groups are a display convenience, not a statistical test.</p>`
      }
    };
    function showLayer(mode) {
      const vis = (id, on) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
      vis("gi-fill", mode === "hotspots");
      vis("kde-fill", mode === "kde");
      ["clusters", "cluster-count", "points"].forEach((l) => vis(l, mode === "points"));
      $("kde-controls").hidden = mode !== "kde";
      const t = L[mode];
      setText("map-headline", t.headline);
      setText("map-sub", t.sub);
      $("map-legend").innerHTML = t.legend;
      setText("map-n", mode === "kde" ? $("kde-label").textContent : t.n);
      $("map-method").innerHTML = t.method;
      ["hotspots", "kde", "points"].forEach((m) => $("layer-" + m).setAttribute("aria-pressed", String(m === mode)));
      if (mode !== "kde" && timer) $("kde-play").click();
    }
    let timer = null;
    function setDecade(d) {
      $("kde-decade").value = d;
      const label = d + "s · " + fmt((kdeIndex.counts || {})[String(d)] || 0) + " events";
      $("kde-label").textContent = d + "s";
      if (!$("kde-controls").hidden) setText("map-n", "n = " + fmt((kdeIndex.counts || {})[String(d)] || 0) + " events in the " + d + "s.");
      if (map.getSource("kde") && kdeData[d]) map.getSource("kde").setData(kdeData[d]);
    }
    ["hotspots", "kde", "points"].forEach((m) => $("layer-" + m).addEventListener("click", () => { showLayer(m); if (m === "kde") setDecade(Number($("kde-decade").value)); }));
    $("kde-decade").addEventListener("input", (e) => setDecade(Number(e.target.value)));
    $("kde-play").addEventListener("click", () => {
      if (timer) { clearInterval(timer); timer = null; $("kde-play").textContent = "Play"; return; }
      $("kde-play").textContent = "Pause";
      timer = setInterval(() => { const cur = Number($("kde-decade").value); setDecade(cur >= 2020 ? 1960 : cur + 10); }, 1100);
    });
    showLayer("hotspots");

    /* ---------- UCDP odds-ratio chart ---------- */
    const REGION = { "Sub-Saharan Africa": "Sub-Saharan Africa", "Northern Africa": "Northern Africa", "Americas": "The Americas", "Other": "Other regions", "Southern Asia": "Southern Asia", "Eastern Europe": "Eastern Europe", "Rest of Europe": "Rest of Europe" };
    const TYPE = { operation: "Operations", offensive: "Offensives", siege: "Sieges", campaign: "Campaigns" };
    function ucdpLabel(r) {
      const t = r.term;
      if (t === "precision_c_country") return "Location known only to country";
      if (t === "precision_c_locality") return "Location known only to locality";
      if (t.startsWith("type_")) return TYPE[t.slice(5)] || t.slice(5);
      if (t.startsWith("region_c_")) return REGION[t.slice(9)] || t.slice(9);
      if (t.startsWith("decade_c_")) return "In the " + t.slice(9);
      return t;
    }
    setText("ucdp-sub", "Of " + fmt(ucdp.nChecked) + " events checked from 1989 onward, " + fmt(ucdp.nMatch) + " (" + pct(ucdp.matchShare) + ") have a UCDP conflict-data record nearby. Gold dots mark a clear difference from the reference group: battles, precisely located, in Western Asia, in the 1990s.");
    forestChart("chart-ucdp", ucdp.oddsRatios, { labelFn: ucdpLabel, xName: "← less likely      more likely →", min: 0.05, max: 20 });
    setText("ucdp-n", "n = " + fmt(ucdp.nChecked) + " events checked, " + fmt(ucdp.nMatch) + " matches.");
    $("ucdp-method").innerHTML = `<p>${escapeHtml(ucdp.method)}</p><p>Model fit: McFadden R² = ${ucdp.fit.prsquared.toFixed(3)}; the model ${ucdp.fit.converged ? "converged" : "did not converge"}. Dots show odds ratios with 95% ranges on a log scale; open dots have a range that includes “no effect”.</p>`;
    renderNotes(meta, (giMeta.caveats || []).concat(kdeIndex.caveats || [], ucdp.caveats || []));
  } catch (err) { showError(err); }
})();
