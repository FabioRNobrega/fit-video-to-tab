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
  const storage = window.chrome && chrome.storage && chrome.storage.local;
  const listeners = [];
  let loaded = false;

  function clampPercent(value, min, max) {
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : 100;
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
    };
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
