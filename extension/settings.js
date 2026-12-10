// Saved settings, shared by the content scripts and the toolbar popup. This
// and popup.js are the only files allowed to use chrome.* APIs. Without
// chrome.storage (the test fixtures load these files as plain page scripts)
// the defaults apply. See Specs/20261203114606-settings-menu/.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});
  // Reddit's top frame matches two content_scripts entries that share one
  // isolated world, so this file can run twice there.
  if (FD.settings) return;

  const STORAGE_KEY = "settings";
  const THEMES = ["system", "light", "dark"];
  // Colors of the controls over a video. "custom" uses the viewer's own colors.
  // They are unrelated to THEMES, which only styles the extension's own pages.
  const PLAYER_PRESETS = {
    black: { background: "#000000", icons: "#ffffff", border: "rgba(255, 255, 255, 0.18)", opacity: 75 },
    perene: { background: "#163c27", icons: "#d8ac5c", border: "#b98a2e", opacity: 85 },
  };
  // The background opacity a theme starts at, and what Reset restores.
  const defaultOpacity = (theme) => (PLAYER_PRESETS[theme] || PLAYER_PRESETS.black).opacity;
  const PLAYER_THEMES = [...Object.keys(PLAYER_PRESETS), "custom"];
  // The interface language (i18n.js) is any language with a file in locales/,
  // which load before this file, as saved settings can arrive right after it. Unset until the viewer chooses; without
  // chrome.storage (the tests) it is English.
  const isUiLanguage = (code) => typeof code === "string" && !!FD.locales && code in FD.locales;
  const storage = window.chrome && chrome.storage && chrome.storage.local;
  const listeners = [];
  let loaded = false;

  function clampPercent(value, min, max, fallback = 100) {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
  }

  // "#rrggbb", or null when the text is not a six-digit hex color.
  function parseHex(text) {
    const match = /^#?([0-9a-f]{6})$/i.exec(String(text).trim());
    return match ? "#" + match[1].toLowerCase() : null;
  }

  function normalize(raw) {
    const value = raw || {};
    const sites = Array.isArray(value.disabledSites) ? value.disabledSites : [];
    return {
      disabledSites: [...new Set(sites.filter((s) => typeof s === "string" && s))].sort(),
      startMuted: value.startMuted === true,
      saturation: clampPercent(value.saturation, 0, 300),
      brightness: clampPercent(value.brightness, 0, 200),
      zoom: clampPercent(value.zoom, 100, 300),
      showFollowBox: value.showFollowBox === true,
      hideFollowHelp: value.hideFollowHelp === true,
      theme: THEMES.includes(value.theme) ? value.theme : "system",
      playerTheme: PLAYER_THEMES.includes(value.playerTheme) ? value.playerTheme : "black",
      playerBackground: parseHex(value.playerBackground) || "#000000",
      playerIcons: parseHex(value.playerIcons) || "#ffffff",
      playerBorder: parseHex(value.playerBorder) || "#2e2e2e",
      playerOpacity: clampPercent(value.playerOpacity, 30, 100, 75),
      // Captions over a filled video (captionOverlay.js). A background opacity
      // of 0 means no background.
      captionColor: parseHex(value.captionColor) || "#ffff00",
      captionOutline: parseHex(value.captionOutline) || "#000000",
      captionBackground: parseHex(value.captionBackground) || "#000000",
      captionBackgroundOpacity: clampPercent(value.captionBackgroundOpacity, 0, 100, 0),
      captionSize: clampPercent(value.captionSize, 50, 200),
      uiLanguage: isUiLanguage(value.uiLanguage) ? value.uiLanguage : storage ? null : "en",
    };
  }

  function playerColors(theme) {
    const { playerBackground, playerIcons, playerBorder } = FD.settings.current;
    return (
      PLAYER_PRESETS[theme] || {
        background: playerBackground,
        icons: playerIcons,
        border: playerBorder,
      }
    );
  }

  // The hostname without a leading "www.", or null for pages that have none
  // (chrome://, file://).
  function siteKey(url) {
    try {
      const { protocol, hostname } = new URL(url);
      if (protocol !== "https:" && protocol !== "http:") return null;
      return hostname.toLowerCase().replace(/^www\./, "") || null;
    } catch (_) {
      return null;
    }
  }

  // An embedded player follows the site in the address bar, which is the last
  // ancestor origin. A strict referrer policy can redact it to "null"; the
  // frame's own host is the fallback.
  function currentSite() {
    const ancestors = window.location.ancestorOrigins;
    const top = ancestors && ancestors.length ? ancestors[ancestors.length - 1] : null;
    return siteKey(top) || siteKey(window.location.href);
  }

  const site = currentSite();

  function apply(raw) {
    FD.settings.current = normalize(raw);
    loaded = true;
    listeners.forEach((fn) => fn());
  }

  FD.settings = {
    current: normalize(null),
    siteKey,
    parseHex,
    playerColors,
    defaultOpacity,
    // Keeps the player's colors on an element as CSS variables, which its
    // shadow root inherits.
    applyPlayerColors(element) {
      const update = () => {
        const { playerTheme, playerOpacity } = FD.settings.current;
        const colors = playerColors(playerTheme);
        element.style.setProperty("--fd-background", colors.background);
        element.style.setProperty("--fd-icon", colors.icons);
        element.style.setProperty("--fd-border", colors.border);
        element.style.setProperty("--fd-opacity", playerOpacity + "%");
      };
      update();
      listeners.push(update);
    },
    // Keeps the caption style on an element as CSS variables, like
    // applyPlayerColors.
    applyCaptionStyle(element) {
      const update = () => {
        const c = FD.settings.current;
        element.style.setProperty("--fd-cc-color", c.captionColor);
        element.style.setProperty("--fd-cc-outline", c.captionOutline);
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.captionBackground.slice(i, i + 2), 16));
        element.style.setProperty("--fd-cc-bg", `rgba(${r}, ${g}, ${b}, ${c.captionBackgroundOpacity / 100})`);
        element.style.setProperty("--fd-cc-size", String(c.captionSize / 100));
      };
      update();
      listeners.push(update);
    },
    isEnabledHere() {
      return loaded && !FD.settings.current.disabledSites.includes(site);
    },
    onChange(fn) {
      listeners.push(fn);
    },
    save(patch) {
      const next = normalize({ ...FD.settings.current, ...patch });
      apply(next);
      return storage ? storage.set({ [STORAGE_KEY]: next }) : Promise.resolve();
    },
  };

  if (!storage) {
    apply(null);
    FD.settings.ready = Promise.resolve();
    return;
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[STORAGE_KEY]) apply(changes[STORAGE_KEY].newValue);
  });
  FD.settings.ready = storage.get(STORAGE_KEY).then(
    (stored) => apply(stored[STORAGE_KEY]),
    () => apply(null)
  );
})();
