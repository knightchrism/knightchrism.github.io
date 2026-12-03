(async function () {
  renderHeader("takur");
  try {
    const [meta, cas, vs, overlay] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/case_takur_ghar.json"),
      fetchJSON("data/analysis/takur_viewshed.json"),
      fetchJSON("data/analysis/takur_viewshed_overlay.json")
    ]);
    await fontsReady();
    renderFooter(meta, "DoD Executive Summary (24 May 2002), AFPS, NMUSAF, ADA495248, Copernicus DEM GLO-30");

    const val = (qid, measure) => {
      const row = (cas.consensus || []).find((c) => c.wikidata_qid === qid && c.measure_type_code === measure);
      return row ? row.value_best : null;
    };
    setKpi("kpi-kia", fmt(val("Q4872492", "kia")));
    setKpi("kpi-wia", fmt(val("Q4872492", "wia")));
    setKpi("kpi-anaconda", fmt(val("Q1476042", "kia")) + " / " + fmt(val("Q1476042", "wia")));

    /* outcome, in the DoD's own words */
    const official = (cas.outcomeAssessments || []).find((a) => !a.is_analyst_own) || (cas.outcomeAssessments || [])[0];
    const q = $("dod-quote");
    if (q && official && official.excerpt) {
      q.innerHTML = "“" + escapeHtml(official.excerpt) + "”<cite>DoD Executive Summary of the Battle of Takur Ghar, 24 May 2002</cite>";
    }
    $("out-official").innerHTML = `
      <p>That sentence is stored as a sourced assessment, not as a 7-point score. Ground held is recorded as yes from those words. Whether the original objective was met is left blank: the same summary records that Petty Officer Roberts was not recovered alive, so a single official yes or no is not assumed.</p>
      ${official && official.objective_text ? `<p>Objective as recorded: “${escapeHtml(official.objective_text)}”.</p>` : ""}`;

    $("objective-framing").innerHTML = `
      <p>The official plan, in the same DoD summary, was to put observation posts at strategic locations to watch enemy movement and direct air strikes. After the fight in the valley became more fluid, “TF MOUNTAIN recognized the need to put U.S. ‘eyes’ on the southern tip of the valley and the ‘ratline.’”</p>
      <p>Takur Ghar “appeared to U.S. planners as a perfect location for an observation post. It dominated the southern approaches to the valley and offered excellent visibility into Marzak, two kilometers to the West. The mountaintop also provided an unobstructed view of the “Whale” on the other side of the valley.”</p>
      <p class="n-line">Source: DoD Executive Summary of the Battle of Takur Ghar, 24 May 2002. Quoted as official framing, not as a measured viewshed.</p>`;

    const takur = (cas.events || []).find((e) => e.qid === "Q4872492");
    setText("takur-place", (takur ? (takur.placeName || "Takur Ghar") + " · " + String(takur.precision || "").replace(/_/g, " ") + " location. " : "") + "Observer 2 m above ground, targets 1.7 m, out to 25 km.");

    $("phases").innerHTML = (cas.phases || []).map((p) => {
      const t = [p.start_time_local, p.end_time_local].filter(Boolean).join("–");
      return `<li><b>${escapeHtml(p.seq + ". " + p.name)}</b><span class="when">${escapeHtml((t || "") + (p.day_night_code ? " · " + p.day_night_code : ""))}</span><div class="what">${escapeHtml(p.notes || "")}</div></li>`;
    }).join("");
    $("obs-body").innerHTML = (cas.observations || []).map((o) =>
      `<tr><td>${escapeHtml(o.name)}</td><td>${escapeHtml((o.measure_type_code || "").toUpperCase())}</td><td class="num">${fmt(o.value_best)}</td><td>${escapeHtml(o.source_name)}</td><td>${escapeHtml(o.excerpt || o.notes || "")}</td></tr>`).join("");

    /* line-of-sight charts */
    const tMarzak = (vs.targets || []).find((t) => t.id === "marzak_official_offset");
    const tRidge = (vs.targets || []).find((t) => t.id === "west_ridge_dem");
    if (vs.profiles && vs.profiles.marzak_official_offset) {
      losProfileChart("chart-los-marzak", vs.profiles.marzak_official_offset);
      setText("los-marzak-n", "n = " + fmt(vs.profiles.marzak_official_offset.length) + " sample points along " + fmt(Math.round(tMarzak ? tMarzak.distance_m : 0)) + " m.");
      $("los-marzak-note").innerHTML = tMarzak
        ? `<p>Straight-line profile on native GLO-30: ${tMarzak.los_clear_profile ? "clear" : "blocked"}. gdal_viewshed at this coordinate: ${tMarzak.in_viewshed ? "visible" : "not visible"}.</p>` +
          (vs.methodDisagreement ? `<p>${escapeHtml(vs.methodDisagreement.note)}</p>` : "") + (tMarzak.caveat ? `<p>${escapeHtml(tMarzak.caveat)}</p>` : "") : "";
    }
    if (vs.profiles && vs.profiles.west_ridge_dem) {
      losProfileChart("chart-los-ridge", vs.profiles.west_ridge_dem);
      setText("los-ridge-n", "n = " + fmt(vs.profiles.west_ridge_dem.length) + " sample points along " + fmt(Math.round(tRidge ? tRidge.distance_m : 0)) + " m.");
      $("los-ridge-note").innerHTML = tRidge
        ? `<p>Straight-line profile: ${tRidge.los_clear_profile ? "clear" : "blocked"}. In the gdal_viewshed: ${tRidge.in_viewshed ? "visible" : "not visible"}.</p>` + (tRidge.caveat ? `<p>${escapeHtml(tRidge.caveat)}</p>` : "") : "";
    }
    $("vs-method").innerHTML = `<p>Observer at the GLO-30 local maximum near the Wikidata point (${vs.observer.lat}, ${vs.observer.lon}, ${vs.observer.elev_m} m), 2 m above ground, 1.7 m target height, 25 km maximum, gdal_viewshed on a 30 m UTM 42N warp.</p><p>${escapeHtml(vs.observer.note || "")}</p>`;

    /* map */
    const map = makeMap("map", meta, { center: [vs.observer.lon, vs.observer.lat], zoom: $("map").clientWidth < 600 ? 9.5 : 10.7, compass: true, extraAttrib: " · Copernicus GLO-30 viewshed" });
    const lineFc = { type: "FeatureCollection", features: [
      { type: "Feature", properties: { name: "2 km west" }, geometry: { type: "LineString", coordinates: (vs.profiles.marzak_official_offset || []).map((p) => [p.lon, p.lat]) } },
      { type: "Feature", properties: { name: "Western ridge" }, geometry: { type: "LineString", coordinates: (vs.profiles.west_ridge_dem || []).map((p) => [p.lon, p.lat]) } }
    ] };
    const SHORT = { marzak_official_offset: "2 km west", west_ridge_dem: "Western ridge" };
    const pts = { type: "FeatureCollection", features: [
      { type: "Feature", properties: { name: "Observer (peak)", kind: "obs" }, geometry: { type: "Point", coordinates: [vs.observer.lon, vs.observer.lat] } },
      ...((vs.targets || []).map((t) => ({ type: "Feature", properties: { name: SHORT[t.id] || t.name, kind: t.id === "marzak_official_offset" ? "tgt-w" : "tgt" }, geometry: { type: "Point", coordinates: [t.lon, t.lat] } })))
    ] };
    map.on("load", () => {
      map.addSource("viewshed", { type: "image", url: overlay.url, coordinates: overlay.coordinates });
      map.addLayer({ id: "viewshed-img", type: "raster", source: "viewshed", paint: { "raster-opacity": 0.55, "raster-fade-duration": 0 } });
      map.addSource("los", { type: "geojson", data: lineFc });
      map.addLayer({ id: "los-line", type: "line", source: "los", paint: { "line-color": "#ffffff", "line-width": 2.5, "line-dasharray": [2, 2] } });
      map.addSource("vs-pts", { type: "geojson", data: pts });
      map.addLayer({ id: "vs-pts", type: "circle", source: "vs-pts", paint: {
        "circle-radius": 8, "circle-color": ["match", ["get", "kind"], "obs", "#c9a227", "#6ab0ee"], "circle-stroke-width": 2, "circle-stroke-color": "#fff" } });
      map.addLayer({ id: "vs-labels", type: "symbol", source: "vs-pts",
        layout: { "text-field": ["get", "name"], "text-anchor": ["match", ["get", "kind"], "obs", "left", "tgt-w", "right", "top"], "text-offset": ["match", ["get", "kind"], "obs", ["literal", [1.2, 0]], "tgt-w", ["literal", [-1.2, 0]], ["literal", [0, 1.2]]], "text-allow-overlap": true, "text-size": 14, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#ffffff", "text-halo-color": "#0b1f3a", "text-halo-width": 2 } });
    });

    const extra = [
      "DoD Executive Summary: Razor 03 approached the HLZ at approximately 0300 local on 4 March 2002. The NMUSAF fact sheet says about 1:00 a.m. Both are official; the times are not reconciled here.",
      "No 7-point outcome rating is assigned. The earlier illustrative “marginal success” score has been removed from the database seed."
    ];
    const notes = (cas.notes || []).concat(extra).filter((n) => !/marginal_success|ILLUSTRATIVE|7-point tactical rating/.test(n));
    const srcs = (cas.sourceLinks || []).map((s) => `<li><a href="${escapeHtml(s.href)}" rel="noopener noreferrer" target="_blank">${escapeHtml(s.title)}${s.date ? " (" + escapeHtml(s.date) + ")" : ""}</a></li>`).join("");
    renderNotes(meta, notes.concat(vs.caveats || []), `<h3>Official sources</h3><ul>${srcs}</ul>`);
  } catch (err) { showError(err); }
})();
