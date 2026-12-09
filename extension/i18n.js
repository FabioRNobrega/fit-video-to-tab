// The interface language: every text the extension shows comes from FD.t(key).
// The language is the viewer's uiLanguage setting, not the browser's, so
// chrome.i18n (which follows only the browser) is used just for the manifest's
// strings in _locales/. The strings themselves are in locales/<code>.js.
// See Specs/20261209114939-interface-language-i18n/.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});
  if (FD.t) return;

  // One file per language in locales/, loaded before this one; English is
  // the fallback. The picker lists them in load order.
  const LOCALES = FD.locales || {};
  const STRINGS = Object.fromEntries(Object.entries(LOCALES).map(([code, l]) => [code, l.strings]));
  const LANGUAGES = Object.entries(LOCALES).map(([code, l]) => ({ code, name: l.name }));

  function language() {
    const chosen = FD.settings && FD.settings.current.uiLanguage;
    return STRINGS[chosen] ? chosen : "en";
  }

  // `vars` fills {name} placeholders.
  FD.t = (key, vars) => {
    const lang = STRINGS[language()];
    let text = key in lang ? lang[key] : key in STRINGS.en ? STRINGS.en[key] : key;
    if (vars) text = text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match));
    return text;
  };

  FD.i18n = {
    strings: STRINGS,
    languages: LANGUAGES,
    language,
    // The browser's language when it is one of ours, else English.
    browserLanguage() {
      const code = String(navigator.language || "").toLowerCase().split("-")[0];
      return STRINGS[code] ? code : "en";
    },
    // Calls fn whenever uiLanguage changes.
    onChange(fn) {
      let last = language();
      FD.settings.onChange(() => {
        const now = language();
        if (now === last) return;
        last = now;
        fn(now);
      });
    },
  };
})();
