// The toolbar popup: shows FD.settings and saves what the viewer changes.
// See Specs/20261203114606-settings-menu/.
(function () {
  const settings = window.__fdExt.settings;
  const byId = (id) => document.getElementById(id);
  const SLIDERS = ["saturation", "brightness", "zoom"];
  let site = null;

  function setSiteEnabled(name, enabled) {
    const others = settings.current.disabledSites.filter((s) => s !== name);
    settings.save({ disabledSites: enabled ? others : [...others, name] });
  }

  function showLevel(name) {
    const input = byId(name);
    const fill = (input.value - input.min) / (input.max - input.min);
    input.style.setProperty("--fill", fill * 100 + "%");
    byId(name + "-value").textContent = input.value + "%";
  }

  function renderSites() {
    const sites = settings.current.disabledSites;
    byId("no-sites").hidden = sites.length > 0;
    byId("disabled-sites").replaceChildren(
      ...sites.map((name) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = name;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Enable";
        button.setAttribute("aria-label", "Enable " + name);
        button.addEventListener("click", () => {
          setSiteEnabled(name, true);
          // The focused button is gone; keep keyboard users in this section.
          byId("sites-title").focus();
        });
        item.append(label, button);
        return item;
      })
    );
  }

  function render() {
    const current = settings.current;
    document.documentElement.dataset.theme = current.theme;
    document.querySelector(`[name="theme"][value="${current.theme}"]`).checked = true;
    byId("site-name").textContent = site || "This page";
    byId("site-enabled").disabled = !site;
    byId("site-enabled").checked = !!site && !current.disabledSites.includes(site);
    byId("site-note").hidden = !!site;
    byId("start-muted").checked = current.startMuted;
    byId("show-follow-box").checked = current.showFollowBox;
    for (const name of SLIDERS) {
      byId(name).value = current[name];
      showLevel(name);
    }
    renderSites();
  }

  byId("site-enabled").addEventListener("change", (e) => setSiteEnabled(site, e.target.checked));
  byId("start-muted").addEventListener("change", (e) =>
    settings.save({ startMuted: e.target.checked })
  );
  byId("show-follow-box").addEventListener("change", (e) =>
    settings.save({ showFollowBox: e.target.checked })
  );
  for (const name of SLIDERS) {
    byId(name).addEventListener("input", () => showLevel(name));
    byId(name).addEventListener("change", (e) => settings.save({ [name]: Number(e.target.value) }));
    byId(name + "-reset").addEventListener("click", () => settings.save({ [name]: 100 }));
  }
  document.querySelectorAll('[name="theme"]').forEach((radio) =>
    radio.addEventListener("change", () => settings.save({ theme: radio.value }))
  );

  byId("version").textContent = "v" + chrome.runtime.getManifest().version;

  Promise.all([chrome.tabs.query({ active: true, currentWindow: true }), settings.ready]).then(
    ([[tab]]) => {
      site = settings.siteKey(tab && tab.url);
      render();
      settings.onChange(render);
      document.body.hidden = false;
    }
  );
})();
