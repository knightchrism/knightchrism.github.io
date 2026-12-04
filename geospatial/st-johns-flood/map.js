/* Gauge map for the St. Johns flood tracker.
   Coordinates and readings are the 4 Dec 2026 NWPS gauge files and the 29 Nov 2026 scene. */
(function () {
  "use strict";

  var technical = document.getElementById("technical");
  if (technical && location.hash === "#technical") technical.open = true;

  var el = document.getElementById("gauge-map");
  if (!el || typeof L === "undefined") return;

  var gauges = [
    {
      n: "1",
      name: "St. Johns River near Cocoa",
      reach: "Upper basin / Cocoa",
      county: "Brevard County",
      lid: "COCF1",
      usgs: "02232400",
      lat: 28.369444444444,
      lon: -80.872777777778,
      dec4: "17.68 ft",
      dec4time: "10:15 a.m. Eastern",
      forecast: "17.7 ft",
      sceneFt: "18.03 ft",
      sceneKm: "13.591 km²",
      sceneOpen: "8.064 km² open water",
      sceneVeg: "5.528 km² flooded vegetation",
      nws: "https://water.noaa.gov/gauges/cocf1",
      usgsUrl: "https://waterdata.usgs.gov/nwis/inventory/?site_no=02232400"
    },
    {
      n: "2",
      name: "St. Johns River above Lake Harney",
      reach: "Lake Harney / Geneva",
      county: "Seminole County",
      lid: "GENF1",
      usgs: "02234000",
      lat: 28.713888888889,
      lon: -81.035555555556,
      dec4: "12.57 ft",
      dec4time: "9:30 a.m. Eastern",
      forecast: "12.6 ft",
      sceneFt: "13.01 ft",
      sceneKm: "46.264 km²",
      sceneOpen: "41.576 km² open water",
      sceneVeg: "4.688 km² flooded vegetation",
      nws: "https://water.noaa.gov/gauges/genf1",
      usgsUrl: "https://waterdata.usgs.gov/nwis/inventory/?site_no=02234000"
    },
    {
      n: "3",
      name: "St. Johns River near Sanford",
      reach: "Lake Jesup / Sanford",
      county: "Seminole County",
      lid: "SNFF1",
      usgs: "02234500",
      lat: 28.837777777778,
      lon: -81.324444444444,
      dec4: "9.19 ft",
      dec4time: "9:30 a.m. Eastern",
      forecast: "9.2 ft",
      sceneFt: "9.14 ft",
      sceneKm: "7.816 km²",
      sceneOpen: "7.501 km² open water",
      sceneVeg: "0.315 km² flooded vegetation",
      nws: "https://water.noaa.gov/gauges/snff1",
      usgsUrl: "https://waterdata.usgs.gov/nwis/inventory/?site_no=02234500"
    },
    {
      n: "4",
      name: "St. Johns River near Deland",
      reach: "Lake Monroe / DeLand",
      county: "Lake County",
      lid: "DLAF1",
      usgs: "02236000",
      lat: 29.008055555556,
      lon: -81.382777777778,
      dec4: "6.5 ft",
      dec4time: "10:30 a.m. Eastern",
      forecast: "6.5 ft",
      sceneFt: "6.42 ft",
      sceneKm: "2.897 km²",
      sceneOpen: "0.359 km² open water",
      sceneVeg: "2.538 km² flooded vegetation",
      nws: "https://water.noaa.gov/gauges/dlaf1",
      usgsUrl: "https://waterdata.usgs.gov/nwis/inventory/?site_no=02236000"
    },
    {
      n: "5",
      name: "St. Johns River at Astor",
      reach: "Astor / Lake George",
      county: "Lake County",
      lid: "ASTF1",
      usgs: "02236125",
      lat: 29.166666666667,
      lon: -81.522222222222,
      dec4: "4.26 ft",
      dec4time: "9:30 a.m. Eastern",
      forecast: "4.3 ft",
      sceneFt: "4.32 ft",
      sceneKm: "5.45 km²",
      sceneOpen: "0.25 km² open water",
      sceneVeg: "5.2 km² flooded vegetation",
      nws: "https://water.noaa.gov/gauges/astf1",
      usgsUrl: "https://waterdata.usgs.gov/nwis/inventory/?site_no=02236125"
    }
  ];

  var map = L.map(el, {
    scrollWheelZoom: false,
    keyboard: true
  });

  var imagery = L.tileLayer(
    "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",
    { attribution: "U.S. Geological Survey, The National Map", maxZoom: 16 }
  );
  var topo = L.tileLayer(
    "https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}",
    { attribution: "U.S. Geological Survey, The National Map", maxZoom: 16 }
  );
  topo.addTo(map);
  L.control.layers(
    { "USGS topo": topo, "USGS imagery": imagery },
    null,
    { collapsed: window.matchMedia("(max-width: 640px)").matches }
  ).addTo(map);

  var bounds = [];
  gauges.forEach(function (g) {
    var icon = L.divIcon({
      className: "gauge-pin",
      html: "<span>" + g.n + "</span>",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -16]
    });
    var marker = L.marker([g.lat, g.lon], {
      icon: icon,
      keyboard: true,
      title: g.name + ", major flood on 4 December 2026",
      alt: g.name
    });
    marker.bindPopup(popup(g));
    marker.addTo(map);
    bounds.push([g.lat, g.lon]);
  });

  map.fitBounds(bounds, { padding: [36, 36] });

  function popup(g) {
    var box = document.createElement("div");
    box.className = "gauge-pop";
    var title = document.createElement("strong");
    title.textContent = g.name;
    var where = document.createElement("p");
    where.className = "where";
    where.textContent = g.reach + " · " + g.county + " · " + g.lid + " · USGS " + g.usgs;
    var now = document.createElement("p");
    now.textContent = "4 December 2026, " + g.dec4time + ": " + g.dec4 + ", major flood. Forecast for 1:00 p.m. Eastern: " + g.forecast + ", still major.";
    var scene = document.createElement("p");
    scene.textContent = "29 November satellite: gauge " + g.sceneFt + ", major. Flooded area beyond the usual river: " + g.sceneKm + " (" + g.sceneOpen + ", " + g.sceneVeg + ").";
    var links = document.createElement("p");
    links.appendChild(link(g.nws, "NWS gauge"));
    links.appendChild(document.createTextNode(" · "));
    links.appendChild(link(g.usgsUrl, "USGS site"));
    box.append(title, where, now, scene, links);
    return box;
  }

  function link(href, text) {
    var a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = text;
    return a;
  }
})();
