(async function () {
  renderHeader("terrain");
  try {
    const [meta, urban, typem] = await Promise.all([
      fetchJSON("data/metadata.json"),
      fetchJSON("data/analysis/urban_trend.json"),
      fetchJSON("data/analysis/type_terrain_model.json")
    ]);
    renderFooter(meta);
    $("data-as-of").textContent = "Data as of " + (meta.exportedAtLabel || meta.dataAsOf);

    const f = urban.finding;
    function spanText(row) {
      return pct(row.shareFrom) + " → " + pct(row.shareTo) + " (Δ " + (row.delta >= 0 ? "+" : "") + pct(row.delta) + ")";
    }
    setKpi("kpi-all", spanText(f.all), "CIs " + (f.all.cisOverlap ? "overlap" : "do not overlap") + " · n=" + fmt(f.all.nFrom) + " / " + fmt(f.all.nTo));
    setKpi("kpi-precise", spanText(f.precise), "battlefield / exact · n=" + fmt(f.precise.nFrom) + " / " + fmt(f.precise.nTo));
    setKpi("kpi-coarse", spanText(f.coarse), "locality / country · n=" + fmt(f.coarse.nFrom) + " / " + fmt(f.coarse.nTo));
    setKpi("kpi-n", fmt(urban.nEvents), fmt(urban.nPrecise) + " precise, " + fmt(urban.nCoarse) + " coarse");

    const survive = f.precise.laterCiExceedsEarlierCi;
    $("urban-finding").innerHTML = survive
      ? `<p><strong>The rise survives the sensitivity check on precise points, and is larger there.</strong> Among battlefield and exact-feature points the urban share goes from ${pct(f.precise.shareFrom)} in the 1960s (n=${fmt(f.precise.nFrom)}) to ${pct(f.precise.shareTo)} in the 2010s (n=${fmt(f.precise.nTo)}); the 95% bootstrap bands do not overlap. Among locality and country points the share is essentially flat (${pct(f.coarse.shareFrom)} → ${pct(f.coarse.shareTo)}), and the bands overlap. The all-points rise (${pct(f.all.shareFrom)} → ${pct(f.all.shareTo)}) is therefore not an artefact of centroids. It is still not a proven change in how wars were fought: land cover is the 2021 surface, cities have grown, and the extract is an inherited Wikidata slice, not a complete census.</p>`
      : `<p><strong>The all-points rise does not survive a conservative reading of the precise-point check.</strong> See the bands and the method note. Land cover is modern, and coverage in the extract is uneven.</p>`;

    urbanTrendChart("chart-urban", urban.series);
    $("urban-n").textContent = "n = " + fmt(urban.nEvents) + " events. Bands are 1,000 within-decade bootstrap resamples (seed " + urban.seed + ").";
    $("urban-method").textContent = urban.method + " " + (urban.caveats || []).join(" ");

    const outcomes = [...new Set((typem.oddsRatios || []).map((r) => r.outcome).filter((o) => o && o !== "event"))];
    const sel = $("type-contrast");
    outcomes.forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o; opt.textContent = o;
      sel.appendChild(opt);
    });
    function drawType() {
      const rows = typem.oddsRatios.filter((r) => r.outcome === sel.value);
      forestChart("chart-type-model", rows);
    }
    sel.addEventListener("change", drawType);
    drawType();
    $("type-n").textContent = "n = " + fmt(typem.n) + " events with slope, elevation and land cover (" + fmt(typem.nDroppedMissing) + " dropped). McFadden R² = " + typem.fit.prsquared.toFixed(3) + " — a weak overall association, reported honestly. The precise-only model (n=" + fmt(typem.preciseFit && typem.preciseFit.n) + ") has R² = " + ((typem.preciseFit && typem.preciseFit.prsquared) || 0).toFixed(3) + ".";
    $("type-method").textContent = typem.method + " " + (typem.caveats || []).join(" ");
  } catch (err) { showError(err); }
})();
