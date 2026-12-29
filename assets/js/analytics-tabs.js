(() => {
  const roots = [...document.querySelectorAll(".analytics-types")];
  if (!roots.length) return;

  const groups = [];

  for (const root of roots) {
    const tablist = root.querySelector('[role="tablist"]');
    const tabs = [...root.querySelectorAll('[role="tab"]')];
    const panels = [...root.querySelectorAll('[role="tabpanel"]')];
    if (!tablist || !tabs.length || tabs.length !== panels.length) continue;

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

    const fromHash = () => {
      const slug = decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();
      if (slug === "environment-water") return tabBySlug("environment");
      return slug ? tabBySlug(slug) || null : null;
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

    groups.push({ root, tabs, select, fromHash });
  }

  if (!groups.length) return;

  const groupForHash = () => {
    for (const group of groups) {
      if (group.fromHash()) return group;
    }
    return null;
  };

  window.addEventListener("hashchange", () => {
    const group = groupForHash();
    if (!group) return;
    group.select(group.fromHash(), { updateHash: false });
    group.root.scrollIntoView({ block: "start" });
  });

  const hashed = groupForHash();
  for (const group of groups) {
    const tab = group.fromHash();
    group.select(tab || group.tabs[0], { updateHash: false });
  }
  if (hashed) {
    // Wait a tick so layout is ready, then bring the tab section into view.
    requestAnimationFrame(() => hashed.root.scrollIntoView({ block: "start" }));
  }
})();
