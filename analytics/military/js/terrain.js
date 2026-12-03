(async function () {
  renderHeader("terrain");
  try {
    const [meta, urban, typem] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/analysis/urban_trend.json"),
      fetchJSON("data/analysis/type_terrain_model.json")
    ]);
    await fontsReady();
    renderFooter(meta, "Wikidata, Copernicus DEM, ESA WorldCover");
    const f = urban.finding;
    setKpi("kpi-all", pct(f.all.shareFrom) + " → " + pct(f.all.shareTo));
    setKpi("kpi-precise", pct(f.precise.shareFrom) + " → " + pct(f.precise.shareTo));
    setKpi("kpi-n", fmt(urban.nEvents));

    /* ---------- urban share ---------- */
    const survive = f.precise.laterCiExceedsEarlierCi;
    const views = {
      all: { headline: "A growing share of events are in urban areas",
             n: "n = " + fmt(urban.nEvents) + " events. " + pct(f.all.shareFrom) + " of " + fmt(f.all.nFrom) + " events in the 1960s, " + pct(f.all.shareTo) + " of " + fmt(f.all.nTo) + " in the 2010s." },
      split: { headline: survive ? "The rise shows up in precisely located events, not approximate ones" : "Precise and approximate locations tell different stories",
               n: "n = " + fmt(urban.nPrecise) + " precisely located and " + fmt(urban.nCoarse) + " approximately located events. Precise: " + pct(f.precise.shareFrom) + " → " + pct(f.precise.shareTo) + ". Approximate: " + pct(f.coarse.shareFrom) + " → " + pct(f.coarse.shareTo) + "." }
    };
    function drawUrban(mode) {
      urbanTrendChart("chart-urban", urban.series, mode);
      setText("urban-headline", views[mode].headline);
      setText("urban-n", views[mode].n);
      $("view-all").setAttribute("aria-pressed", String(mode === "all"));
      $("view-split").setAttribute("aria-pressed", String(mode === "split"));
    }
    $("view-all").addEventListener("click", () => drawUrban("all"));
    $("view-split").addEventListener("click", () => drawUrban("split"));
    drawUrban("all");
    $("urban-method").innerHTML = `
      <p>${escapeHtml(urban.method)}</p>
      <p>The rise holds up when only precisely located events are used (${pct(f.precise.shareFrom)} → ${pct(f.precise.shareTo)}; n = ${fmt(f.precise.nFrom)} and ${fmt(f.precise.nTo)}), and the bands do not overlap. For events located only to a town or country the share is flat (${pct(f.coarse.shareFrom)} → ${pct(f.coarse.shareTo)}). So the rise is not an artefact of approximate locations. It is still not proof of a change in how wars were fought.</p>`;

    /* ---------- event type vs terrain ---------- */
    const TYPE = { operation: ["Operations", "operations"], offensive: ["Offensives", "offensives"], siege: ["Sieges", "sieges"], campaign: ["Campaigns", "campaigns"] };
    const LC = { "lc_tree cover": "Tree cover", "lc_bare/sparse vegetation": "Bare or sparse ground", "lc_grassland": "Grassland", "lc_cropland": "Cropland", "lc_permanent water": "Open water", "lc_shrubland": "Shrubland", "lc_other": "Other land cover", slope_z: "Steeper slope", elev_z: "Higher elevation" };
    const label = (r) => LC[r.term] || r.term;
    const outcomes = [...new Set((typem.oddsRatios || []).map((r) => r.outcome).filter((o) => o && o !== "event"))];
    const key = (o) => o.replace(" vs battle", "");
    const sel = $("type-contrast");
    outcomes.forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o; opt.textContent = (TYPE[key(o)] || [key(o)])[0];
      sel.appendChild(opt);
    });
    const clear = (r) => r.ciLow > 1 || r.ciHigh < 1;
    function drawType() {
      const rows = typem.oddsRatios.filter((r) => r.outcome === sel.value && r.term !== "const");
      const name = TYPE[key(sel.value)] || [key(sel.value), key(sel.value)];
      const slope = rows.find((r) => r.term === "slope_z"), elev = rows.find((r) => r.term === "elev_z");
      const parts = [];
      if (slope && clear(slope)) parts.push(slope.or > 1 ? "steeper ground" : "flatter ground");
      if (elev && clear(elev)) parts.push(elev.or > 1 ? "higher elevations" : "lower elevations");
      setText("type-headline", parts.length ? name[0] + " are fought on " + parts.join(" and ") + " than battles" : "Terrain does little to tell " + name[1] + " from battles");
      setText("type-sub", "Does each kind of terrain make " + name[1] + " more or less likely than battles? Gold dots are clear differences. Open dots are not. “Steeper slope” and “higher elevation” mean one standard deviation above average; land cover is compared with built-up areas.");
      forestChart("chart-type-model", rows, { labelFn: label, xName: "← less likely      more likely →", min: 0.05, max: 30 });
    }
    sel.addEventListener("change", drawType);
    drawType();
    setText("type-n", "n = " + fmt(typem.n) + " events with terrain data (" + fmt(typem.nDroppedMissing) + " left out). Overall, terrain only weakly predicts event type (McFadden R² = " + typem.fit.prsquared.toFixed(3) + ").");
    $("type-method").innerHTML = `<p>${escapeHtml(typem.method)}</p><p>A second model using only precisely located events (n = ${fmt(typem.preciseFit && typem.preciseFit.n)}) has R² = ${((typem.preciseFit && typem.preciseFit.prsquared) || 0).toFixed(3)}. Dots show odds ratios with 95% ranges on a log scale.</p>`;
    renderNotes(meta, (urban.caveats || []).concat(typem.caveats || []));
  } catch (err) { showError(err); }
})();
