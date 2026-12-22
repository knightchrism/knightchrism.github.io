/* Load X's official embed script only after the visitor clicks. */
(function () {
  "use strict";
  var feed = document.getElementById("ground-feed");
  var btn = document.getElementById("load-x-feed");
  if (!feed || !btn) return;

  function load() {
    if (feed.getAttribute("data-x-loaded") === "1") return;
    feed.setAttribute("data-x-loaded", "1");
    btn.disabled = true;
    btn.textContent = "Loading posts from X…";
    var script = document.createElement("script");
    script.src = "https://platform.twitter.com/widgets.js";
    script.async = true;
    script.charset = "utf-8";
    script.addEventListener("load", function () {
      btn.hidden = true;
      /* Widget resize can nudge a horizontal scroller off the first post. */
      function pinStart() {
        if (window.matchMedia("(max-width: 860px)").matches && feed.scrollLeft < 420) {
          feed.scrollLeft = 0;
        }
      }
      setTimeout(pinStart, 400);
      setTimeout(pinStart, 1400);
    });
    script.addEventListener("error", function () {
      feed.removeAttribute("data-x-loaded");
      btn.disabled = false;
      btn.textContent = "Load posts from X";
    });
    document.body.appendChild(script);
  }

  btn.addEventListener("click", load);
})();
