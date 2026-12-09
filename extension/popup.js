// The toolbar popup: shows FD.settings and saves what the viewer changes.
// See Specs/20261203114606-settings-menu/.
(function () {
  const settings = window.__fdExt.settings;
  const byId = (id) => document.getElementById(id);
  // Each slider's id is its setting's name; the value is what Reset restores.
  const SLIDERS = { saturation: 100, brightness: 100, zoom: 100, playerOpacity: 75 };
  // Custom color fields, and the preview variable each one sets.
  const COLORS = {
    playerBackground: "--fd-background",
    playerIcons: "--fd-icon",
    playerBorder: "--fd-border",
  };
  // Caption color fields, and the preview variable each one sets.
  const CAPTION_COLORS = {
    captionColor: "--fd-caption-color",
    captionOutline: "--fd-caption-outline",
  };
  const CAPTION_DEFAULTS = { captionColor: "#ffd400", captionOutline: "#000000" };
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const captionPreview = byId("caption-preview");
  const preview = byId("player-preview");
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

  function selectTab(selected) {
    for (const tab of tabs) {
      tab.setAttribute("aria-selected", tab === selected);
      tab.tabIndex = tab === selected ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = tab !== selected;
    }
    document.querySelector("main").scrollTop = 0;
  }

  function setInvalid(name, invalid) {
    byId(name).setAttribute("aria-invalid", invalid);
    const [group, errorId] =
      name in CAPTION_COLORS ? [CAPTION_COLORS, "caption-hex-error"] : [COLORS, "hex-error"];
    const anyInvalid = Object.keys(group).some((n) => byId(n).ariaInvalid === "true");
    byId(errorId).textContent = anyInvalid ? "Enter six digits, like #2F7A4F." : "";
  }

  function renderColorFields(names) {
    for (const name of names) {
      const input = byId(name);
      byId(name + "-picker").value = settings.current[name];
      // Leave text alone while it is being typed or corrected.
      if (input !== document.activeElement && input.ariaInvalid !== "true") {
        input.value = settings.current[name].toUpperCase();
      }
    }
  }

  function renderCaptions() {
    const current = settings.current;
    byId("caption-language").value = current.captionLanguage;
    document.querySelectorAll('[name="caption-size"]').forEach((radio) => {
      radio.checked = radio.value === current.captionSize;
    });
    captionPreview.dataset.size = current.captionSize;
    byId("caption-box").checked = current.captionBox;
    captionPreview.classList.toggle("has-box", current.captionBox);
    renderColorFields(Object.keys(CAPTION_COLORS));
  }

  function renderPlayer() {
    const { playerTheme } = settings.current;
    document.querySelectorAll('[name="player-theme"]').forEach((radio) => {
      const colors = settings.playerColors(radio.value);
      const swatch = radio.parentElement.querySelector(".swatch");
      swatch.style.background = `linear-gradient(135deg, ${colors.background} 50%, ${colors.icons} 50%)`;
      radio.checked = radio.value === playerTheme;
    });
    byId("custom-colors").hidden = playerTheme !== "custom";
    renderColorFields(Object.keys(COLORS));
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
    for (const name of Object.keys(SLIDERS)) {
      byId(name).value = current[name];
      showLevel(name);
    }
    renderPlayer();
    renderCaptions();
    renderSites();
  }

  byId("site-enabled").addEventListener("change", (e) => setSiteEnabled(site, e.target.checked));
  byId("start-muted").addEventListener("change", (e) =>
    settings.save({ startMuted: e.target.checked })
  );
  byId("caption-box").addEventListener("change", (e) =>
    settings.save({ captionBox: e.target.checked })
  );
  byId("show-follow-box").addEventListener("change", (e) =>
    settings.save({ showFollowBox: e.target.checked })
  );
  for (const [name, initial] of Object.entries(SLIDERS)) {
    byId(name).addEventListener("input", () => showLevel(name));
    byId(name).addEventListener("change", (e) => settings.save({ [name]: Number(e.target.value) }));
    byId(name + "-reset").addEventListener("click", () => settings.save({ [name]: initial }));
  }
  document.querySelectorAll('[name="theme"]').forEach((radio) =>
    radio.addEventListener("change", () => settings.save({ theme: radio.value }))
  );

  for (const tab of tabs) {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const step = e.key === "ArrowRight" ? 1 : -1;
      const other = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
      selectTab(other);
      other.focus();
    });
  }

  settings.applyPlayerColors(preview);
  document.querySelectorAll('[name="player-theme"]').forEach((radio) =>
    radio.addEventListener("change", () => settings.save({ playerTheme: radio.value }))
  );
  byId("playerOpacity").addEventListener("input", (e) =>
    preview.style.setProperty("--fd-opacity", e.target.value + "%")
  );
  settings.applyCaptionStyle(captionPreview);
  byId("caption-language").addEventListener("change", (e) =>
    settings.save({ captionLanguage: e.target.value })
  );
  document.querySelectorAll('[name="caption-size"]').forEach((radio) =>
    radio.addEventListener("change", () => settings.save({ captionSize: radio.value }))
  );
  byId("caption-colors-reset").addEventListener("click", () => {
    Object.keys(CAPTION_COLORS).forEach((name) => setInvalid(name, false));
    settings.save(CAPTION_DEFAULTS);
  });

  const colorFields = [
    ...Object.entries(COLORS).map(([name, variable]) => [name, variable, preview]),
    ...Object.entries(CAPTION_COLORS).map(([name, variable]) => [name, variable, captionPreview]),
  ];
  for (const [name, variable, target] of colorFields) {
    const picker = byId(name + "-picker");
    picker.addEventListener("input", () => target.style.setProperty(variable, picker.value));
    picker.addEventListener("change", () => {
      setInvalid(name, false);
      settings.save({ [name]: picker.value });
    });

    // Saved while typing, because closing the popup skips the change event.
    byId(name).addEventListener("input", (e) => {
      const color = settings.parseHex(e.target.value);
      if (!color) return;
      setInvalid(name, false);
      settings.save({ [name]: color });
    });
    byId(name).addEventListener("change", (e) => {
      const color = settings.parseHex(e.target.value);
      setInvalid(name, !color);
      if (color) e.target.value = color.toUpperCase();
    });
  }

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
