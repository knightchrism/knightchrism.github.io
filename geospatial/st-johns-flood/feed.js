/* Load X's official embed script only when the feed is near the screen. */
(function () {
  "use strict";
  var feed = document.getElementById("ground-feed");
  if (!feed) return;

  function load() {
    if (feed.getAttribute("data-x-loaded") === "1") return;
    feed.setAttribute("data-x-loaded", "1");
    var script = document.createElement("script");
    script.src = "https://platform.twitter.com/widgets.js";
    script.async = true;
    script.charset = "utf-8";
    script.addEventListener("load", function () {
      /* Widget resize can nudge a horizontal scroller off the first post. */
      function pinStart() {
        if (window.matchMedia("(max-width: 860px)").matches && feed.scrollLeft < 420) {
          feed.scrollLeft = 0;
        }
      }
      setTimeout(pinStart, 400);
      setTimeout(pinStart, 1400);
    });
    document.body.appendChild(script);
  }

  if (!("IntersectionObserver" in window)) {
    load();
    return;
  }

  var watcher = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      load();
      watcher.disconnect();
    });
  }, { rootMargin: "240px 0px" });
  watcher.observe(feed);
})();
