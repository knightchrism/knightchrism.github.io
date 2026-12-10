// Preselect a service from ?plan= without treating an unknown value as the first service.
(function () {
  var SERVICES = {
    "custom maps & dashboards": "Custom maps & dashboards",
    "data preparation & automation": "Data preparation & automation",
    "managed hosting & maintenance": "Managed hosting & maintenance"
  };
  var LEGACY = {
    "starter map": "Custom maps & dashboards",
    "custom dashboard": "Custom maps & dashboards",
    "custom dashboard or tool": "Custom maps & dashboards",
    "data pipelines": "Data preparation & automation",
    "integrations": "Data preparation & automation",
    "hosting only": "Managed hosting & maintenance"
  };
  var LEGACY_LABEL = {
    "starter map": "Custom maps & dashboards",
    "custom dashboard": "Custom dashboard",
    "custom dashboard or tool": "Custom dashboard",
    "data pipelines": "Data pipelines",
    "integrations": "Integrations",
    "hosting only": "Hosting only"
  };
  var GLOBES = [
    "Roof Globe",
    "Flood & Risk Globe",
    "Permits Globe",
    "Neighborhood Score Globe",
    "Single Globe",
    "Advanced Globes"
  ];
  var AGENTS = [
    "Automated record alerts",
    "Data cleanup pipelines",
    "Parcel or site reports",
    "Ask-your-map assistants",
    "Sample alert",
    "Sample brief",
    "Scoping call"
  ];
  var AGENT_ALIASES = {
    "request a sample alert": "Sample alert",
    "request a sample brief": "Sample brief",
    "book a scoping call": "Scoping call",
    "book a 20-minute scoping call": "Scoping call",
    "book a 20 minute scoping call": "Scoping call"
  };
  var TWINS = [
    "Digital twins",
    "Digital twin scoping call"
  ];
  var MAPS = [
    "Custom fantasy map",
    "Orvandel parchment map",
    "Varnhollow RPG map",
    "Vessarine isotype map",
    "Thalvarin Isles atlas plate",
    "Beneath the First Coast block diagram",
    "Beneath Sinkhole Alley block diagram"
  ];
  var ANALYTICS = [
    "Military Warfare History",
    "Cyber Security",
    "Real Estate & Property",
    "Utilities & Infrastructure",
    "Environment & Water",
    "Emergency Management & Resilience",
    "Transportation & Logistics",
    "Public Health",
    "Energy & Solar",
    "Agriculture & Land"
  ];
  var select = document.getElementById("plan");
  var note = document.getElementById("plan-note");
  var requested = document.getElementById("requested-item");
  if (!select) return;

  function show(text) {
    if (requested) requested.value = text || "";
    if (!note) return;
    if (!text) {
      note.textContent = "";
      note.hidden = true;
      return;
    }
    note.textContent = text;
    note.hidden = false;
  }

  function choose(name) {
    var want = name.toLowerCase();
    for (var i = 0; i < select.options.length; i++) {
      if (select.options[i].value !== "" && select.options[i].text.toLowerCase() === want) {
        select.selectedIndex = i;
        return true;
      }
    }
    select.selectedIndex = 0;
    return false;
  }

  function plain(value) {
    return String(value).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  }

  var raw = new URLSearchParams(location.search).get("plan");
  if (raw == null) return;
  var key = plain(raw).toLowerCase();
  if (!key) return;

  if (SERVICES[key]) {
    choose(SERVICES[key]);
    return;
  }
  if (LEGACY[key]) {
    choose(LEGACY[key]);
    show("Earlier link: " + LEGACY_LABEL[key]);
    return;
  }
  if (key === "custom quote") {
    select.selectedIndex = 0;
    show("General inquiry. Choose a service if one fits, or leave Select a service.");
    if (requested) requested.value = "General inquiry";
    return;
  }
  for (var g = 0; g < GLOBES.length; g++) {
    if (GLOBES[g].toLowerCase() === key) {
      choose("Custom maps & dashboards");
      show("Requested: " + GLOBES[g]);
      return;
    }
  }
  if (AGENT_ALIASES[key]) {
    key = AGENT_ALIASES[key].toLowerCase();
  }
  for (var a = 0; a < AGENTS.length; a++) {
    if (AGENTS[a].toLowerCase() === key) {
      choose("Data preparation & automation");
      show("Requested: " + AGENTS[a]);
      return;
    }
  }
  for (var d = 0; d < TWINS.length; d++) {
    if (TWINS[d].toLowerCase() === key) {
      choose("Custom maps & dashboards");
      show("Requested: " + TWINS[d]);
      return;
    }
  }
  for (var m = 0; m < MAPS.length; m++) {
    if (MAPS[m].toLowerCase() === key) {
      choose("Custom maps & dashboards");
      show("Requested: " + MAPS[m]);
      return;
    }
  }
  for (var n = 0; n < ANALYTICS.length; n++) {
    if (ANALYTICS[n].toLowerCase() === key) {
      choose("Data preparation & automation");
      show("Requested: " + ANALYTICS[n]);
      return;
    }
  }
  select.selectedIndex = 0;
  var shown = plain(raw);
  if (shown.length > 180) shown = shown.slice(0, 180) + "…";
  show(shown ? "Requested: " + shown : "");
})();
