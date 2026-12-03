(() => {
  const openers = [...document.querySelectorAll("a[data-dialog]")];
  if (!openers.length) return;

  let lastFocus = null;

  const openFrom = (link) => {
    const dialog = document.getElementById(link.getAttribute("data-dialog") || "");
    if (!dialog || typeof dialog.showModal !== "function") return false;
    const img = dialog.querySelector("img");
    const full = link.getAttribute("href");
    if (img && full && img.getAttribute("src") !== full) img.setAttribute("src", full);
    lastFocus = link;
    if (!dialog.open) dialog.showModal();
    const closeBtn = dialog.querySelector(".fmap-dialog-close");
    if (closeBtn) closeBtn.focus();
    return true;
  };

  openers.forEach((link) => {
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      if (openFrom(link)) e.preventDefault();
    });
  });

  document.querySelectorAll("dialog.fmap-dialog").forEach((dialog) => {
    const closeBtn = dialog.querySelector(".fmap-dialog-close");
    if (closeBtn) closeBtn.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
    });
  });
})();
