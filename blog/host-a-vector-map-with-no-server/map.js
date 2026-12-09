(function () {
  var el = document.getElementById("fl-map");
  if (!el || typeof pmtiles === "undefined" || typeof maplibregl === "undefined") {
    if (el) el.setAttribute("data-error", "missing script");
    return;
  }
  window.addEventListener("error", function (event) {
    el.setAttribute("data-error", event.message || "script error");
  });

  var protocol = new pmtiles.Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);

  var archive = new URL("florida-counties.pmtiles", window.location.href).href;
  var map = new maplibregl.Map({
    container: el,
    style: {
      version: 8,
      sources: {
        counties: {
          type: "vector",
          url: "pmtiles://" + archive,
          attribution: "U.S. Census Bureau, 2023 Cartographic Boundary File"
        }
      },
      layers: [
        { id: "background", type: "background", paint: { "background-color": "#e7eef6" } },
        {
          id: "counties-fill",
          type: "fill",
          source: "counties",
          "source-layer": "counties",
          paint: { "fill-color": "#132d52", "fill-opacity": 0.9 }
        },
        {
          id: "counties-line",
          type: "line",
          source: "counties",
          "source-layer": "counties",
          paint: { "line-color": "#c9a227", "line-width": 1.25 }
        }
      ]
    },
    bounds: [[-87.7, 24.4], [-79.9, 31.1]],
    fitBoundsOptions: { padding: 28 },
    maxZoom: 10,
    attributionControl: true
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("error", function (event) {
    var err = event && event.error;
    el.setAttribute("data-error", (err && err.message) || "map error");
  });

  map.on("click", "counties-fill", function (event) {
    var feature = event.features && event.features[0];
    if (!feature) return;
    var props = feature.properties || {};
    var name = props.NAMELSAD || props.NAME || "County";
    var html = "<b>" + escapeHtml(name) + "</b>";
    if (props.ALAND) {
      var sqmi = Math.round(Number(props.ALAND) / 2589988.110336);
      html += "<br>Land area about " + sqmi.toLocaleString("en-US") + " sq mi";
    }
    new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
      .setLngLat(event.lngLat)
      .setHTML(html)
      .addTo(map);
  });

  map.on("mouseenter", "counties-fill", function () {
    map.getCanvas().style.cursor = "pointer";
  });
  map.on("mouseleave", "counties-fill", function () {
    map.getCanvas().style.cursor = "";
  });

  map.on("idle", function () {
    var drawn = map.queryRenderedFeatures({ layers: ["counties-fill"] });
    el.setAttribute("data-ready", "true");
    el.setAttribute("data-features", String(drawn.length));
  });

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
})();
