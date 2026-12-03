(async () => {
  renderHeader("index");
  try {
    const [meta, p, t] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/prices.json"), fetchJSON("data/taxroll.json")]);
    renderFooter(meta);
    setKpi("kpi-metros", fmt(p.kpi.areas));
    setKpi("kpi-counties", fmt(t.kpi.counties));
    setKpi("kpi-pages", "3");
  } catch (err) { showError(err); }
})();
