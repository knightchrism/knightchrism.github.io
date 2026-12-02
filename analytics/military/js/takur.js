(async function () {
  renderHeader("takur");
  try {
    const [meta, cas, vs, overlay] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/case_takur_ghar.json"),
      fetchJSON("data/analysis/takur_viewshed.json"),
      fetchJSON("data/analysis/takur_viewshed_overlay.json")
    ]);
    renderFooter(meta);
    $("data-as-of").textContent = "Data as of " + (meta.exportedAtLabel || meta.dataAsOf);

    const val = (qid, measure) => {
      const row = (cas.consensus || []).find((c) => c.wikidata_qid === qid && c.measure_type_code === measure);
      return row ? row.value_best : null;
    };
    setKpi("kpi-kia", fmt(val("Q4872492", "kia")), "US killed at Takur Ghar (DoD + AFPS, n=2, disagreement 0)");
    setKpi("kpi-wia", fmt(val("Q4872492", "wia")), "US wounded (AFPS official release)");
    setKpi("kpi-anaconda-kia", fmt(val("Q1476042", "kia")), "US killed in Operation Anaconda (ADA495248); 7 of 8 at Takur Ghar");
    setKpi("kpi-anaconda-wia", fmt(val("Q1476042", "wia")), "US wounded in Operation Anaconda (ADA495248)");

    const official = (cas.outcomeAssessments || []).find((a) => !a.is_analyst_own) || (cas.outcomeAssessments || [])[0];
    const q = document.getElementById("dod-quote");
    if (q && official && official.excerpt) {
      q.innerHTML = "“" + escapeHtml(official.excerpt) + "”<cite>DoD Executive Summary of the Battle of Takur Ghar, 24 May 2002.</cite>";
    }
    $("out-official").innerHTML = `
      <p>That sentence is stored as a sourced tactical assessment, not as a 7-point score. Ground held is recorded as yes from those words. Whether the original objective was met is left null: the same summary records that Petty Officer Roberts was not recovered alive, so a single official yes or no is not assumed.</p>
      <p class="small muted">${official && official.objective_text ? "Objective as recorded: “" + escapeHtml(official.objective_text) + "”." : ""}</p>`;

    $("objective-framing").innerHTML = `
      <p>The official plan, in the same DoD summary, was to put observation posts at strategic locations to watch enemy movement and direct air strikes. After the fight in the valley became more fluid, “TF MOUNTAIN recognized the need to put U.S. ‘eyes’ on the southern tip of the valley and the ‘ratline.’” Takur Ghar “appeared to U.S. planners as a perfect location for an observation post. It dominated the southern approaches to the valley and offered excellent visibility into Marzak, two kilometers to the West. The mountaintop also provided an unobstructed view of the “Whale” on the other side of the valley.”</p>
      <p class="small muted">Source: DoD Executive Summary of the Battle of Takur Ghar, 24 May 2002. Quoted as official framing, not as a measured viewshed.</p>`;

    const takur = (cas.events || []).find((e) => e.qid === "Q4872492");
    if (takur) {
      $("takur-place").textContent = (takur.placeName || "Takur Ghar") + " · " + (takur.precision || "");
    }

    const phaseList = $("phases");
    if (phaseList) {
      phaseList.innerHTML = (cas.phases || []).map((p) => {
        const t = [p.start_time_local, p.end_time_local].filter(Boolean).join("–");
        return `<li><b>${escapeHtml(p.seq + ". " + p.name)}</b><span class="muted small">${escapeHtml((t || "") + (p.day_night_code ? " · " + p.day_night_code : ""))}</span><div class="small">${escapeHtml(p.notes || "")}</div></li>`;
      }).join("");
    }
    const obsBody = $("obs-body");
    if (obsBody) {
      obsBody.innerHTML = (cas.observations || []).map((o) =>
        `<tr><td>${escapeHtml(o.name)}</td><td>${escapeHtml((o.measure_type_code || "").toUpperCase())}</td><td class="num">${fmt(o.value_best)}</td><td>${escapeHtml(o.source_name)}</td><td class="small">${escapeHtml(o.excerpt || o.notes || "")}</td></tr>`
      ).join("");
    }
    const srcList = $("sources");
    if (srcList) {
      srcList.innerHTML = (cas.sourceLinks || []).map((s) =>
        `<li><a href="${escapeHtml(s.href)}" rel="noopener noreferrer" target="_blank">${escapeHtml(s.title)}${s.date ? ` <small>${escapeHtml(s.date)}</small>` : ""}</a></li>`
      ).join("");
    }
    const noteList = $("case-notes");
    const extra = [
      "DoD Executive Summary: Razor 03 approached the HLZ at approximately 0300 local on 4 March 2002. The NMUSAF fact sheet says about 1:00 a.m. Both are official; the times are not reconciled here.",
      "No 7-point outcome rating is assigned. The earlier illustrative “marginal success” score has been removed from the database seed."
    ];
    if (noteList) noteList.innerHTML = (cas.notes || []).concat(extra).filter((n) => !/marginal_success|ILLUSTRATIVE|7-point tactical rating/.test(n)).map((n) => `<li>${escapeHtml(n)}</li>`).join("");

    const tMarzak = (vs.targets || []).find((t) => t.id === "marzak_official_offset");
    const tRidge = (vs.targets || []).find((t) => t.id === "west_ridge_dem");
    if (vs.profiles && vs.profiles.marzak_official_offset) {
      losProfileChart("chart-los-marzak", vs.profiles.marzak_official_offset);
      $("los-marzak-note").textContent = tMarzak
        ? ("Straight-line profile on native GLO-30: " + (tMarzak.los_clear_profile ? "clear" : "blocked") +
          ". gdal_viewshed at this coordinate: " + (tMarzak.in_viewshed ? "visible" : "not visible") +
          (vs.methodDisagreement ? " " + vs.methodDisagreement.note : "") + " " + (tMarzak.caveat || ""))
        : "";
    }
    if (vs.profiles && vs.profiles.west_ridge_dem) {
      losProfileChart("chart-los-ridge", vs.profiles.west_ridge_dem);
      $("los-ridge-note").textContent = tRidge
        ? ("Straight-line profile: " + (tRidge.los_clear_profile ? "clear" : "blocked") +
          ". In the gdal_viewshed: " + (tRidge.in_viewshed ? "visible" : "not visible") + ". " + (tRidge.caveat || ""))
        : "";
    }
    $("vs-method").textContent = "Observer at the GLO-30 local maximum near the Wikidata point (" +
      vs.observer.lat + ", " + vs.observer.lon + ", " + vs.observer.elev_m + " m), 2 m AGL, 1.7 m target, 25 km maximum, gdal_viewshed on a 30 m UTM 42N warp. " +
      (vs.observer.note || "") + " " + (vs.caveats || []).join(" ");

    const style = (meta.basemap && meta.basemap.style) || "https://tiles.openfreemap.org/styles/dark";
    const attrib = (meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors";
    const map = new maplibregl.Map({
      container: "map", style,
      center: [vs.observer.lon, vs.observer.lat],
      zoom: 11.4,
      attributionControl: false
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attrib + " · Copernicus GLO-30 viewshed" }), "bottom-right");
    addMapHomeButton("map");

    const lineFc = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { name: "LOS to 2 km west" },
          geometry: { type: "LineString", coordinates: (vs.profiles.marzak_official_offset || []).map((p) => [p.lon, p.lat]) }
        },
        {
          type: "Feature",
          properties: { name: "LOS to west ridge" },
          geometry: { type: "LineString", coordinates: (vs.profiles.west_ridge_dem || []).map((p) => [p.lon, p.lat]) }
        }
      ]
    };
    const pts = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { name: "Observer (GLO-30 peak)", kind: "obs" }, geometry: { type: "Point", coordinates: [vs.observer.lon, vs.observer.lat] } },
        ...((vs.targets || []).map((t) => ({
          type: "Feature",
          properties: { name: t.name, kind: "tgt", visible: t.in_viewshed },
          geometry: { type: "Point", coordinates: [t.lon, t.lat] }
        })))
      ]
    };

    map.on("load", () => {
      map.addSource("viewshed", {
        type: "image",
        url: overlay.url,
        coordinates: overlay.coordinates
      });
      map.addLayer({
        id: "viewshed-img",
        type: "raster",
        source: "viewshed",
        paint: { "raster-opacity": 0.75, "raster-fade-duration": 0 }
      });
      map.addSource("los", { type: "geojson", data: lineFc });
      map.addLayer({
        id: "los-line", type: "line", source: "los",
        paint: { "line-color": "#e8eef8", "line-width": 2, "line-dasharray": [2, 2] }
      });
      map.addSource("vs-pts", { type: "geojson", data: pts });
      map.addLayer({
        id: "vs-pts", type: "circle", source: "vs-pts",
        paint: {
          "circle-radius": 7,
          "circle-color": ["match", ["get", "kind"], "obs", "#c9a227", "#4aa3e8"],
          "circle-stroke-width": 1.4,
          "circle-stroke-color": "#fff"
        }
      });
      map.addLayer({
        id: "vs-labels", type: "symbol", source: "vs-pts",
        layout: { "text-field": ["get", "name"], "text-offset": [0, 1.2], "text-size": 11, "text-font": ["Noto Sans Regular"] },
        paint: { "text-color": "#e8eef8", "text-halo-color": "#08172c", "text-halo-width": 1.2 }
      });
    });
  } catch (err) { showError(err); }
})();
