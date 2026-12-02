(() => {
  renderHeader("index");
  fetchJSON("data/metadata.json").then((meta) => {
    renderFooter(meta);
    const el = document.getElementById("data-as-of");
    if (el) el.textContent = "Data as of " + (meta.exportedAtLabel || meta.dataAsOf);
  }).catch(showError);
})();
