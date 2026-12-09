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
    black: { background: "#000000", icons: "#ffffff", border: "rgba(255, 255, 255, 0.18)" },
    perene: { background: "#163c27", icons: "#d8ac5c", border: "#b98a2e" },
  };
  const PLAYER_THEMES = [...Object.keys(PLAYER_PRESETS), "custom"];
  // Captions (captions.js). The size is a font size that follows the window.
  // The one list of caption languages: each with its bundled Vosk model in
  // vendor/vosk/models/ (fetched by scripts/fetchCaptionModel.sh). Menus and
  // the worker read it from here.
  const CAPTION_MODELS = {
    en: "vosk-model-small-en-us-0.15",
    ja: "vosk-model-small-ja-0.22",
    es: "vosk-model-small-es-0.42",
    pt: "vosk-model-small-pt-0.3",
    sv: "vosk-model-small-sv-rhasspy-0.15",
    zh: "vosk-model-small-cn-0.22",
  };
  const CAPTION_LANGUAGES = Object.keys(CAPTION_MODELS);
  // The interface language (i18n.js) is any language with a file in locales/,
  // which load before this file, as saved settings can arrive right after it. Unset until the viewer chooses; without
  // chrome.storage (the tests) it is English.
  const isUiLanguage = (code) => typeof code === "string" && !!FD.locales && code in FD.locales;
  const CAPTION_SIZES = {
    small: "clamp(16px, 2.2vw, 30px)",
    medium: "clamp(20px, 3vw, 42px)",
    large: "clamp(26px, 4.2vw, 58px)",
  };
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
      hideCaptionHelp: value.hideCaptionHelp === true,
      theme: THEMES.includes(value.theme) ? value.theme : "system",
      playerTheme: PLAYER_THEMES.includes(value.playerTheme) ? value.playerTheme : "black",
      playerBackground: parseHex(value.playerBackground) || "#000000",
      playerIcons: parseHex(value.playerIcons) || "#ffffff",
      playerBorder: parseHex(value.playerBorder) || "#2e2e2e",
      playerOpacity: clampPercent(value.playerOpacity, 30, 100, 75),
      uiLanguage: isUiLanguage(value.uiLanguage) ? value.uiLanguage : storage ? null : "en",
      captionLanguage: CAPTION_LANGUAGES.includes(value.captionLanguage)
        ? value.captionLanguage
        : "en",
      captionSize: value.captionSize in CAPTION_SIZES ? value.captionSize : "medium",
      captionColor: parseHex(value.captionColor) || "#ffd400",
      captionOutline: parseHex(value.captionOutline) || "#000000",
      captionBox: value.captionBox !== false,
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
    captionLanguages: CAPTION_LANGUAGES,
    captionModel: (language) => CAPTION_MODELS[language],
    playerColors,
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
    // Keeps the caption settings on an element as CSS variables. Returns a
    // function that stops updating it, as caption layers come and go.
    applyCaptionStyle(element) {
      const update = () => {
        const { captionColor, captionOutline, captionSize, captionBox } = FD.settings.current;
        element.style.setProperty("--fd-caption-color", captionColor);
        element.style.setProperty("--fd-caption-outline", captionOutline);
        element.style.setProperty("--fd-caption-size", CAPTION_SIZES[captionSize]);
        // A dark box behind the words, like YouTube's, reads over any picture.
        element.style.setProperty("--fd-caption-box", captionBox ? "rgba(8, 8, 8, 0.75)" : "transparent");
      };
      update();
      listeners.push(update);
      return () => {
        const index = listeners.indexOf(update);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    isEnabledHere() {
      return loaded && !FD.settings.current.disabledSites.includes(site);
    },
    onChange(fn) {
      listeners.push(fn);
    },
    save(patch) {
      // The first interface language chosen is also where captions start.
      if (FD.settings.current.uiLanguage === null && patch.uiLanguage && !("captionLanguage" in patch)) {
        patch = { ...patch, captionLanguage: patch.uiLanguage };
      }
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
