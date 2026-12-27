/* Reusable per-step feedback for training web guides.
   Adds a collapsible report form under each instructional step and posts it
   to the site's existing Web3Forms endpoint. No inline script. */
(function () {
  "use strict";

  var ENDPOINT = "https://api.web3forms.com/submit";
  var ACCESS_KEY = "1dbe6ff3-3837-4bf6-806f-6bb06a7e58e5";
  var SKIP_TITLE = /^(?:\d+(?:\.\d+)*\.?\s+)?(contents|table of contents|glossary|sources(?: for this guide)?)$/i;

  function clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function levelOf(el) {
    return Number(el.tagName.charAt(1));
  }

  function isExplicitStep(title) {
    return /^step\s+\d+/i.test(title);
  }

  function isNumbered(title) {
    return /^\d+(?:\.\d+)*\.?\s+\S/.test(title);
  }

  function isNumberedSub(title) {
    return /^\d+\.\d+/.test(title);
  }

  function isStepHeading(title) {
    if (!title || SKIP_TITLE.test(title)) return false;
    return isExplicitStep(title) || isNumbered(title);
  }

  function isChildStep(title) {
    return isExplicitStep(title) || isNumberedSub(title);
  }

  function guideTitle() {
    var h1 = document.querySelector("main h1, h1");
    var fromH1 = h1 ? clean(h1.textContent) : "";
    var fromDoc = clean(document.title);
    // Prefer the document title when the h1 is a generic series title.
    if (fromDoc && fromH1 && fromDoc !== fromH1 && /florida/i.test(fromDoc) && !/florida/i.test(fromH1)) {
      return fromDoc;
    }
    return fromH1 || fromDoc || "Training guide";
  }

  function collectSteps() {
    var root = document.querySelector("main") || document.body;
    var headings = Array.prototype.slice.call(root.querySelectorAll("h2, h3, h4"));
    var steps = [];
    for (var i = 0; i < headings.length; i++) {
      var heading = headings[i];
      var title = clean(heading.textContent);
      if (!isStepHeading(title)) continue;

      var next = headings[i + 1] || null;
      var lvl = levelOf(heading);
      var container = false;
      if (next && levelOf(next) > lvl) {
        for (var j = i + 1; j < headings.length; j++) {
          if (levelOf(headings[j]) <= lvl) break;
          if (isChildStep(clean(headings[j].textContent))) {
            container = true;
            break;
          }
        }
      }
      if (container) continue;

      var endBefore = null;
      for (var k = i + 1; k < headings.length; k++) {
        if (levelOf(headings[k]) <= lvl) {
          endBefore = headings[k];
          break;
        }
      }
      steps.push({ heading: heading, title: title, endBefore: endBefore, root: root });
    }
    return steps;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function hidden(name, value) {
    var input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    return input;
  }

  function buildWidget(step, index, guide) {
    var id = "gk-step-feedback-" + index;
    var details = el("details", "gk-step-feedback");
    details.setAttribute("data-step", step.title);

    var summary = document.createElement("summary");
    summary.textContent = "Report if this step isn't working or is unclear";
    details.appendChild(summary);

    var form = el("form", "gk-step-feedback-form");
    form.setAttribute("action", ENDPOINT);
    form.setAttribute("method", "POST");
    form.setAttribute("accept-charset", "UTF-8");
    form.noValidate = false;

    form.appendChild(hidden("access_key", ACCESS_KEY));
    form.appendChild(hidden("subject", "Training Step Feedback: " + guide + " — " + step.title));
    form.appendChild(hidden("from_name", "GeoKnight GIS training guide"));
    form.appendChild(hidden("guide", guide));
    form.appendChild(hidden("step", step.title));
    form.appendChild(hidden("page_url", location.href.split("#")[0]));

    var hpWrap = el("div", "gk-step-feedback-hp");
    hpWrap.setAttribute("aria-hidden", "true");
    var hpLabel = document.createElement("label");
    hpLabel.setAttribute("for", id + "-botcheck");
    hpLabel.textContent = "Leave this empty";
    var hp = document.createElement("input");
    hp.type = "checkbox";
    hp.name = "botcheck";
    hp.id = id + "-botcheck";
    hp.tabIndex = -1;
    hp.autocomplete = "off";
    hpWrap.appendChild(hpLabel);
    hpWrap.appendChild(hp);
    form.appendChild(hpWrap);

    var context = el("p", "gk-step-feedback-context", "Reporting on: " + step.title);
    form.appendChild(context);

    var fieldset = el("fieldset", "gk-step-feedback-types");
    var legend = document.createElement("legend");
    legend.textContent = "What kind of issue is this?";
    fieldset.appendChild(legend);
    var options = el("div", "gk-step-feedback-options");
    var types = ["Step not working", "Step unclear", "Other"];
    types.forEach(function (label, n) {
      var optId = id + "-type-" + n;
      var lab = document.createElement("label");
      lab.setAttribute("for", optId);
      var radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "issue_type";
      radio.id = optId;
      radio.value = label;
      if (n === 0) radio.checked = true;
      lab.appendChild(radio);
      lab.appendChild(document.createTextNode(label));
      options.appendChild(lab);
    });
    fieldset.appendChild(options);
    form.appendChild(fieldset);

    var msgLabel = el("label", "gk-step-feedback-label", "Details");
    msgLabel.setAttribute("for", id + "-message");
    var area = document.createElement("textarea");
    area.id = id + "-message";
    area.name = "message";
    area.required = true;
    area.rows = 4;
    area.placeholder = "Describe what went wrong or what wasn't clear...";
    form.appendChild(msgLabel);
    form.appendChild(area);

    var emailLabel = el("label", "gk-step-feedback-label", "Your email (optional, for a reply)");
    emailLabel.setAttribute("for", id + "-email");
    var email = document.createElement("input");
    email.type = "email";
    email.id = id + "-email";
    email.name = "email";
    email.autocomplete = "email";
    email.placeholder = "Your email (optional, for a reply)";
    form.appendChild(emailLabel);
    form.appendChild(email);

    var actions = el("div", "gk-step-feedback-actions");
    var button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Send report";
    actions.appendChild(button);
    form.appendChild(actions);

    var status = el("p", "gk-step-feedback-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.appendChild(status);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      sendReport(form, button, status, step.title);
    });

    details.appendChild(form);
    return details;
  }

  function setStatus(status, state, text) {
    status.setAttribute("data-state", state || "");
    status.textContent = text || "";
  }

  function sendReport(form, button, status, stepTitle) {
    if (!form.reportValidity()) return;
    var honey = form.querySelector('input[name="botcheck"]');
    if (honey && honey.checked) return;

    var data = new FormData(form);
    var email = String(data.get("email") || "").trim();
    if (!email) data.delete("email");
    if (honey && !honey.checked) data.delete("botcheck");

    button.disabled = true;
    setStatus(status, "pending", "Sending…");

    fetch(ENDPOINT, {
      method: "POST",
      body: data,
      headers: { Accept: "application/json" }
    }).then(function (response) {
      return response.json().then(function (body) {
        return { ok: response.ok, body: body };
      }).catch(function () {
        return { ok: false, body: null };
      });
    }).then(function (result) {
      if (result.ok && result.body && result.body.success) {
        setStatus(status, "ok", "Thanks — your report for " + stepTitle + " has been sent.");
        button.disabled = true;
        var fields = form.querySelectorAll("textarea, input, button");
        for (var i = 0; i < fields.length; i++) fields[i].disabled = true;
      } else {
        button.disabled = false;
        setStatus(status, "error", "Could not send right now. You can email info@geoknightgis.com with the step name.");
      }
    }).catch(function () {
      button.disabled = false;
      setStatus(status, "error", "Could not send right now. You can email info@geoknightgis.com with the step name.");
    });
  }

  function insertWidget(step, widget) {
    if (step.endBefore && step.endBefore.parentNode) {
      step.endBefore.parentNode.insertBefore(widget, step.endBefore);
      return;
    }
    step.root.appendChild(widget);
  }

  function init() {
    if (document.querySelector(".gk-step-feedback")) return;
    var guide = guideTitle();
    var steps = collectSteps();
    steps.forEach(function (step, index) {
      insertWidget(step, buildWidget(step, index + 1, guide));
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
