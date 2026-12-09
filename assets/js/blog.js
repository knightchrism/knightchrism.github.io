(function () {
  var list = document.getElementById("blog-list");
  var q = document.getElementById("blog-q");
  var empty = document.getElementById("blog-empty");
  var count = document.getElementById("blog-count");
  if (!list || !q || !empty || !count) return;
  var cards = Array.prototype.slice.call(list.querySelectorAll(".blog-card"));
  var chips = Array.prototype.slice.call(document.querySelectorAll(".blog-chip"));
  var form = document.querySelector(".blog-tools");
  var cat = "All";

  function apply() {
    var s = (q.value || "").trim().toLowerCase();
    var n = 0;
    cards.forEach(function (card) {
      var okCat = cat === "All" || card.getAttribute("data-cat") === cat;
      var hay = card.getAttribute("data-search") || "";
      var show = okCat && (!s || hay.indexOf(s) !== -1);
      card.hidden = !show;
      if (show) n += 1;
    });
    empty.hidden = n !== 0;
    count.textContent = n + (n === 1 ? " write-up" : " write-ups");
  }

  if (form) form.addEventListener("submit", function (e) { e.preventDefault(); apply(); });
  q.addEventListener("input", apply);
  chips.forEach(function (btn) {
    btn.addEventListener("click", function () {
      cat = btn.getAttribute("data-cat") || "All";
      chips.forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      apply();
    });
  });
})();
