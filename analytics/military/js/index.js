(async () => {
  renderHeader("index");
  try {
    const meta = await fetchJSON("data/metadata.json");
    renderFooter(meta);
    const n = (meta.counts && (meta.counts.events || meta.counts.total)) || null;
    setKpi("kpi-events", fmt(n || 2506));
    const dr = meta.dateRange || {};
    const y0 = String(dr.min || dr.start || "1960").slice(0, 4), y1 = String(dr.max || dr.end || "").slice(0, 4);
    setKpi("kpi-years", y1 ? y0 + " – " + y1 : y0 + " – present");
    setKpi("kpi-pages", "4");
  } catch (err) { showError(err); }
})();
