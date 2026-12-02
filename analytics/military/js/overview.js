(async function () {
  renderHeader("overview");
  try {
    const { meta, features } = await loadEventsAndMeta();
    const [gi, giMeta, kdeIndex, ucdp] = await Promise.all([
      fetchJSON("data/analysis/gi_star_hex.geojson"),
      fetchJSON("data/analysis/gi_star_meta.json"),
      fetchJSON("data/analysis/kde_index.json"),
      fetchJSON("data/analysis/ucdp_model.json")
    ]);
    renderFooter(meta);
    $("data-as-of").textContent = "Data as of " + (meta.exportedAtLabel || meta.dataAsOf);

    setKpi("kpi-events", fmt(features.length), "commercial-safe extract, 1960–present");
    setKpi("kpi-hot", fmt((giMeta.classCounts || {}).hot || 0), "of " + fmt(giMeta.nHexes) + " hexes, 250 km grid");
    setKpi("kpi-cold", fmt((giMeta.classCounts || {}).cold || 0), "FDR-corrected, 999 permutations");
    setKpi("kpi-ucdp", pct(ucdp.matchShare), fmt(ucdp.nMatch) + " of " + fmt(ucdp.nChecked) + " checked events");

    const style = (meta.basemap && meta.basemap.style) || "https://tiles.openfreemap.org/styles/dark";
    const attrib = (meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors";
    const map = new maplibregl.Map({
      container: "map", style, center: [35, 25], zoom: 1.6,
      attributionControl: false, pitch: 0
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attrib }), "bottom-right");
    addMapHomeButton("map");

    const kdeDecades = [1960, 1970, 1980, 1990, 2000, 2010, 2020];
    const kdeData = {};

    function paintGi() {
      return {
        "fill-color": [
          "match", ["get", "class"],
          "hot", "#c9a227",
          "cold", "#4aa3e8",
          "rgba(255,255,255,0)"
        ],
        "fill-opacity": [
          "match", ["get", "class"],
          "hot", 0.7,
          "cold", 0.55,
          0
        ],
        "fill-outline-color": [
          "match", ["get", "class"],
          "hot", "#e6c35c",
          "cold", "#7ec8f0",
          "rgba(0,0,0,0)"
        ]
      };
    }

    map.on("load", async () => {
      map.addSource("gi", { type: "geojson", data: gi });
      map.addLayer({ id: "gi-fill", type: "fill", source: "gi", paint: paintGi() });

      for (const d of kdeDecades) {
        kdeData[d] = await fetchJSON("data/analysis/kde_" + d + ".geojson");
      }
      map.addSource("kde", { type: "geojson", data: kdeData[2010] });
      map.addLayer({
        id: "kde-fill",
        type: "fill",
        source: "kde",
        layout: { visibility: "none" },
        paint: {
          "fill-color": [
            "interpolate", ["linear"], ["get", "level"],
            0, "rgba(201,162,39,0.05)",
            1, "rgba(201,162,39,0.55)"
          ],
          "fill-opacity": 0.7,
          "fill-outline-color": "rgba(201,162,39,.35)"
        }
      });

      map.addSource("events", {
        type: "geojson",
        data: { type: "FeatureCollection", features },
        cluster: true, clusterMaxZoom: 7, clusterRadius: 42
      });
      map.addLayer({
        id: "clusters", type: "circle", source: "events",
        filter: ["has", "point_count"],
        layout: { visibility: "none" },
        paint: {
          "circle-color": "#c9a227", "circle-opacity": 0.85,
          "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 100, 24, 400, 30],
          "circle-stroke-width": 1, "circle-stroke-color": "#0b1f3a"
        }
      });
      map.addLayer({
        id: "points", type: "circle", source: "events",
        filter: ["!", ["has", "point_count"]],
        layout: { visibility: "none" },
        paint: { "circle-color": "#c9a227", "circle-radius": 4, "circle-stroke-width": 0.7, "circle-stroke-color": "#08172c" }
      });

      map.on("click", "gi-fill", (e) => {
        const p = e.features[0].properties;
        if (p.class === "not significant") return;
        new maplibregl.Popup({ closeButton: false })
          .setLngLat(e.lngLat)
          .setHTML(`<strong>${escapeHtml(p.class)} hex</strong><div>count ${fmt(p.count)} · Gi* z ${p.giZ}<br>FDR p ${p.pFdr}</div>`)
          .addTo(map);
      });
    });

    const legend = $("map-legend");
    function setLegend(mode) {
      if (mode === "hotspots") {
        legend.innerHTML = `<li><i style="background:#c9a227"></i>Hot (FDR ≤ 0.05)</li><li><i style="background:#4aa3e8"></i>Cold (FDR ≤ 0.05)</li>`;
        $("map-method").textContent = giMeta.method + " n = " + fmt(giMeta.nEvents) + " events, " + fmt(giMeta.nOccupied) + " occupied hexes of " + fmt(giMeta.nHexes) + ".";
      } else if (mode === "kde") {
        legend.innerHTML = `<li><i style="background:#c9a227"></i>Kernel density contours (300 km bandwidth)</li>`;
        $("map-method").textContent = kdeIndex.method;
      } else {
        legend.innerHTML = `<li><i style="background:#c9a227"></i>Event points (clustered)</li>`;
        $("map-method").textContent = "Each point is a commercial-safe milhist event. Clusters are a display convenience, not a statistical hot-spot test.";
      }
    }
    setLegend("hotspots");

    function showLayer(mode) {
      const vis = (id, on) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
      vis("gi-fill", mode === "hotspots");
      vis("kde-fill", mode === "kde");
      vis("clusters", mode === "points");
      vis("points", mode === "points");
      $("kde-controls").hidden = mode !== "kde";
      setLegend(mode);
      ["layer-hotspots", "layer-kde", "layer-points"].forEach((id) => {
        $(id).setAttribute("aria-pressed", id === "layer-" + (mode === "hotspots" ? "hotspots" : mode) ? "true" : "false");
      });
    }
    $("layer-hotspots").addEventListener("click", () => showLayer("hotspots"));
    $("layer-kde").addEventListener("click", () => showLayer("kde"));
    $("layer-points").addEventListener("click", () => showLayer("points"));

    function setDecade(d) {
      $("kde-decade").value = d;
      $("kde-label").textContent = d + "s · n = " + fmt((kdeIndex.counts || {})[String(d)] || 0);
      if (map.getSource("kde") && kdeData[d]) map.getSource("kde").setData(kdeData[d]);
    }
    $("kde-decade").addEventListener("input", (e) => setDecade(Number(e.target.value)));
    let timer = null;
    $("kde-play").addEventListener("click", () => {
      if (timer) { clearInterval(timer); timer = null; $("kde-play").textContent = "Play"; return; }
      $("kde-play").textContent = "Pause";
      timer = setInterval(() => {
        const cur = Number($("kde-decade").value);
        const next = cur >= 2020 ? 1960 : cur + 10;
        setDecade(next);
      }, 1100);
    });
    setDecade(2010);

    forestChart("chart-ucdp", ucdp.oddsRatios);
    $("ucdp-n").textContent = "n = " + fmt(ucdp.nChecked) + " checked events, " + fmt(ucdp.nMatch) + " matches (" + pct(ucdp.matchShare) + "). McFadden R² = " + ucdp.fit.prsquared.toFixed(3) + ". Model " + (ucdp.fit.converged ? "converged" : "did not converge") + ".";
    $("ucdp-method").textContent = ucdp.method + " " + (ucdp.caveats || []).join(" ");
  } catch (err) { showError(err); }
})();
