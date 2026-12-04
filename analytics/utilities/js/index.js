(async () => {
  renderHeader("index");
  try {
    const [meta, o, r, p] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/outages.json"), fetchJSON("data/reliability.json"), fetchJSON("data/prices.json")]);
    renderFooter(meta);
    setKpi("kpi-events", fmt(o.kpi.events));
    setKpi("kpi-utils", fmt(r.kpi.utilities2025));
    setKpi("kpi-pages", "3");
    setText("pick-outages", `About ${fmt(o.kpi.last5, 0)} outages a year now hit 50,000+ customers, up from ${fmt(o.kpi.first5, 0)} in 2002–2006. Weather causes ${fmt(o.cause.weatherShare, 1)}%.`);
    setText("pick-reliability", `U.S. outage minutes without major events rose ${fmt(r.trendX.slope, 2)} a year since 2013. Florida's fell to ${fmt(r.fl.x[r.fl.x.length - 1], 1)}, about half the national ${fmt(r.nat.x[r.nat.x.length - 1], 1)}.`);
    setText("pick-prices", `No significant link: across 50 states and DC, price explains ${fmt(p.regX.r2 * 100, 1)}% of outage minutes (r = ${signed(p.regX.r, 2)}, p = ${p.regX.pr.toFixed(2)}).`);
  } catch (err) { showError(err); }
})();
