(async function () {
  renderHeader("weather");
  try {
    const [meta, wx] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/analysis/weather_anomalies.json")
    ]);
    await fontsReady();
    renderFooter(meta, "Wikidata, NASA POWER MERRA-2");
    const s = wx.summary || {};
    const partial = wx.status === "partial";
    $("sample-note").innerHTML = partial
      ? `<b>${fmt(wx.nWithClimatology)} events</b> from the documented sample have NASA POWER climatology. ${fmt(wx.nPendingOrSkipped || 0)} sampled events fall before 1981, when MERRA-2 daily coverage begins, and are left out.`
      : `<b>${fmt(wx.nWithClimatology)} events</b> sampled from ${fmt(wx.nPool)} day-precise events.`;

    setKpi("kpi-n", fmt(wx.nWithClimatology) + (partial ? " of " + fmt(wx.nSampleTarget) : ""));
    if (s.shareWarmerThanClim) setKpi("kpi-warm", pct(s.shareWarmerThanClim.share));
    if (s.shareTempAbsZgt2) setKpi("kpi-unusual", pct(s.shareTempAbsZgt2.share));

    const zT = (wx.events || []).map((e) => e.zTemp).filter((v) => v != null);
    const zP = (wx.events || []).map((e) => e.zPrecip).filter((v) => v != null);
    const nearShare = (arr) => arr.length ? arr.filter((v) => v >= -1 && v < 1).length / arr.length : 0;
    if (zT.length) setText("temp-headline", nearShare(zT) >= 0.5 ? "Most events were fought in near-normal temperatures" : "Event temperatures compared with the 1991–2020 normal");
    if (zP.length) setText("precip-headline", nearShare(zP) >= 0.5 ? "Most events were fought in near-normal rainfall" : "Event rainfall compared with the 1991–2020 normal");
    zBandsChart("chart-ztemp", zT, ["Much\ncolder", "Colder", "Near\nnormal", "Warmer", "Much\nwarmer"], { color: "#c9a227" });
    zBandsChart("chart-zprecip", zP, ["Much\ndrier", "Drier", "Near\nnormal", "Wetter", "Much\nwetter"], { color: "#c9a227" });
    setText("temp-n", "n = " + fmt(zT.length) + " events. " + (s.shareTempAbsZgt2 ? pct(s.shareTempAbsZgt2.share) + " were unusually hot or cold." : ""));
    setText("precip-n", "n = " + fmt(zP.length) + " events. " + (s.sharePrecipAbsZgt2 ? pct(s.sharePrecipAbsZgt2.share) + " were unusually dry or wet." : ""));
    const bandNote = "<p>Bars group each event by its z-score: much colder/drier is below −2, colder/drier is −2 to −1, near normal is −1 to +1, warmer/wetter is +1 to +2, and much warmer/wetter is above +2. A z-score of 0 means the event matched the 1991–2020 average for that place and calendar window.</p>";
    $("temp-method").innerHTML = bandNote + `<p>${escapeHtml(wx.climatology || "")}</p>` + (s.zTemp ? `<p>Average temperature z-score ${s.zTemp.mean.toFixed(2)} (95% range ${s.zTemp.ciLow.toFixed(2)} to ${s.zTemp.ciHigh.toFixed(2)}).</p>` : "");
    $("precip-method").innerHTML = bandNote + `<p>${escapeHtml(wx.climatology || "")}</p>` + (s.zPrecip ? `<p>Average precipitation z-score ${s.zPrecip.mean.toFixed(2)} (95% range ${s.zPrecip.ciLow.toFixed(2)} to ${s.zPrecip.ciHigh.toFixed(2)}).</p>` : "");

    const map = makeMap("map", meta, { center: [30, 20], zoom: 1.4 });
    const fc = {
      type: "FeatureCollection",
      features: (wx.events || []).filter((e) => e.lon != null).map((e) => ({ type: "Feature", geometry: { type: "Point", coordinates: [e.lon, e.lat] }, properties: e }))
    };
    setText("map-n", "n = " + fmt(fc.features.length) + " events.");
    map.on("load", () => {
      map.addSource("sample", { type: "geojson", data: fc });
      map.addLayer({
        id: "sample-pts", type: "circle", source: "sample",
        paint: {
          "circle-radius": 7,
          "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "zTemp"], 0], -2, "#6ab0ee", 0, "#f2f6fc", 2, "#c9a227"],
          "circle-stroke-width": 1.2, "circle-stroke-color": "#0b1f3a"
        }
      });
    });
    map.on("click", "sample-pts", (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat)
        .setHTML(`<strong>${escapeHtml(p.name || "")}</strong><div>${escapeHtml(p.start || "")}</div>`).addTo(map);
    });
    map.on("mouseenter", "sample-pts", () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "sample-pts", () => { map.getCanvas().style.cursor = ""; });
    renderNotes(meta, wx.caveats || []);
  } catch (err) { showError(err); }
})();
