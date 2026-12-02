(async function () {
  renderHeader("weather");
  try {
    const [meta, wx] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/analysis/weather_anomalies.json")
    ]);
    renderFooter(meta);
    $("data-as-of").textContent = "Data as of " + (meta.exportedAtLabel || meta.dataAsOf);

    const s = wx.summary || {};
    const pending = wx.nPendingOrSkipped || 0;
    $("sample-note").textContent = (wx.method || "") +
      (wx.status === "partial" ? " This package currently has climatologies for " + fmt(wx.nWithClimatology) + " of the " + fmt(wx.nSampleTarget) + " sampled events (" + fmt(pending) + " still pending or skipped); figures will be refreshed when the fetch finishes." : "");

    setKpi("kpi-n", fmt(wx.nWithClimatology), "of " + fmt(wx.nSampleTarget) + " sampled from " + fmt(wx.nPool) + " day-precise events (seed " + wx.seed + ")");
    if (s.zTemp) setKpi("kpi-temp", s.zTemp.mean.toFixed(2), "95% CI " + s.zTemp.ciLow.toFixed(2) + " to " + s.zTemp.ciHigh.toFixed(2) + " · n=" + s.zTemp.n);
    if (s.zPrecip) setKpi("kpi-precip", s.zPrecip.mean.toFixed(2), "95% CI " + s.zPrecip.ciLow.toFixed(2) + " to " + s.zPrecip.ciHigh.toFixed(2) + " · n=" + s.zPrecip.n);
    if (s.shareWarmerThanClim) setKpi("kpi-warm", pct(s.shareWarmerThanClim.share), "95% CI " + pct(s.shareWarmerThanClim.ciLow) + "–" + pct(s.shareWarmerThanClim.ciHigh));

    const zT = (wx.events || []).map((e) => e.zTemp).filter((v) => v != null);
    const zP = (wx.events || []).map((e) => e.zPrecip).filter((v) => v != null);
    histogramChart("chart-ztemp", zT, { color: "#c9a227", xName: "Temperature z vs 1991–2020 window" });
    histogramChart("chart-zprecip", zP, { color: "#4aa3e8", xName: "Precipitation z vs 1991–2020 window" });
    $("wx-method").textContent = (wx.climatology || "") + " " + (wx.caveats || []).join(" ");

    const style = (meta.basemap && meta.basemap.style) || "https://tiles.openfreemap.org/styles/dark";
    const attrib = (meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors";
    const map = new maplibregl.Map({ container: "map", style, center: [30, 20], zoom: 1.4, attributionControl: false });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attrib }), "bottom-right");
    addMapHomeButton("map");
    const fc = {
      type: "FeatureCollection",
      features: (wx.events || []).filter((e) => e.lon != null).map((e) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [e.lon, e.lat] },
        properties: e
      }))
    };
    map.on("load", () => {
      map.addSource("sample", { type: "geojson", data: fc });
      map.addLayer({
        id: "sample-pts", type: "circle", source: "sample",
        paint: {
          "circle-radius": 6,
          "circle-color": [
            "interpolate", ["linear"], ["coalesce", ["get", "zTemp"], 0],
            -2, "#4aa3e8", 0, "#e8eef8", 2, "#c9a227"
          ],
          "circle-stroke-width": 0.8,
          "circle-stroke-color": "#08172c"
        }
      });
    });
    map.on("click", "sample-pts", (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat)
        .setHTML(`<strong>${escapeHtml(p.name || "")}</strong><div>${escapeHtml(p.start || "")}<br>temp z ${p.zTemp} · precip z ${p.zPrecip}</div>`)
        .addTo(map);
    });
  } catch (err) { showError(err); }
})();
