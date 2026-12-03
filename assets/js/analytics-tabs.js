(() => {
  const roots = [...document.querySelectorAll(".analytics-types")];
  if (!roots.length) return;

  const hashSlug = () =>
    decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();

  const groups = [];

  roots.forEach((root) => {
    const tablist = root.querySelector('[role="tablist"]');
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const panels = [...root.querySelectorAll('[role="tabpanel"]')];
    if (!tablist || !tabs.length || tabs.length !== panels.length) return;

    const slugOf = (tab) => (tab.getAttribute("aria-controls") || "").trim();
    const tabBySlug = (slug) => tabs.find((t) => slugOf(t) === slug);

    const select = (tab, { updateHash = true, focus = false } = {}) => {
      if (!tab) return;

      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !on;
      });

      if (focus) {
        tab.focus();
        tab.scrollIntoView({ inline: "nearest", block: "nearest" });
      }

      if (updateHash) {
        const slug = slugOf(tab);
        if (slug && location.hash.replace(/^#/, "") !== slug) {
          history.replaceState(null, "", "#" + slug);
        }
      }
    };

    tablist.addEventListener("click", (e) => {
      const tab = e.target.closest('[role="tab"]');
      if (!tab || !tablist.contains(tab)) return;
      select(tab, { updateHash: true });
    });

    tablist.addEventListener("keydown", (e) => {
      const current = e.target.closest('[role="tab"]');
      if (!current || !tablist.contains(current)) return;

      const i = tabs.indexOf(current);
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        next = tabs[(i + 1) % tabs.length];
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        next = tabs[(i - 1 + tabs.length) % tabs.length];
      } else if (e.key === "Home") {
        next = tabs[0];
      } else if (e.key === "End") {
        next = tabs[tabs.length - 1];
      } else {
        return;
      }
      e.preventDefault();
      select(next, { updateHash: true, focus: true });
    });

    groups.push({ root, tabs, tabBySlug, select });
  });

  const groupForSlug = (slug) => {
    if (!slug) return null;
    return groups.find((g) => g.tabBySlug(slug)) || null;
  };

  window.addEventListener("hashchange", () => {
    const group = groupForSlug(hashSlug());
    if (!group) return;
    group.select(group.tabBySlug(hashSlug()), { updateHash: false });
    group.root.scrollIntoView({ block: "start" });
  });

  const opening = groupForSlug(hashSlug());
  groups.forEach((group) => {
    const tab = opening === group ? group.tabBySlug(hashSlug()) : null;
    group.select(tab || group.tabs[0], { updateHash: false });
  });
  if (opening) {
    requestAnimationFrame(() => opening.root.scrollIntoView({ block: "start" }));
  }
})();
