(async () => {
  renderHeader("index");
  try {
    const meta = await fetchJSON("data/meta.json");
    renderFooter(meta);
    setKpi("kpi-cves", fmt(meta.counts.cves));
    setKpi("kpi-breaches", fmt(meta.counts.breaches));
    setKpi("kpi-pages", "3");
  } catch (err) { showError(err); }
})();
