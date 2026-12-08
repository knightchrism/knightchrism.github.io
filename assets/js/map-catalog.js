(() => {
  const chips = [...document.querySelectorAll(".mc-chip")];
  const cards = [...document.querySelectorAll(".mc-card")];
  const count = document.getElementById("mc-count");
  if (!chips.length || !cards.length) return;
  const apply = (filter) => {
    let shown = 0;
    cards.forEach((c) => {
      const on = filter === "all" || c.dataset.cat === filter;
      c.hidden = !on;
      if (on) shown++;
    });
    chips.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
    if (count) count.textContent = "Showing " + shown + (shown === 1 ? " map" : " maps");
  };
  chips.forEach((b) => b.addEventListener("click", () => apply(b.dataset.filter)));
})();
