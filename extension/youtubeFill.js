// YouTube-specific cleanup: while a video on this page is filled (via
// fillTab.js's generic .fd-fill-active mechanism), hide YouTube's own page
// chrome that can end up visible behind or around the filled video instead
// of staying out of the way — the classic-layout column container, and the
// masthead's own container/background. Each is restored exactly as found
// the moment fill exits. While our own captions are on (captions.js marks the
// video fd-captions-on), YouTube's caption window is hidden the same way, so
// captions never show twice.
(function () {
  const TARGET_SELECTORS = [
    "#columns.style-scope.ytd-watch-flexy, #columns",
    "#container.style-scope.ytd-masthead",
    "#background.style-scope.ytd-masthead",
  ];
  const FILLED_SELECTOR = ".fd-fill-active";
  const CAPTION_SELECTORS = [".ytp-caption-window-container"];
  const CAPTIONS_ON_SELECTOR = ".fd-captions-on";

  // [{ el, prevDisplay }] while hidden, else null
  const groups = {
    page: { selectors: TARGET_SELECTORS, when: FILLED_SELECTOR, hidden: null },
    captions: { selectors: CAPTION_SELECTORS, when: CAPTIONS_ON_SELECTOR, hidden: null },
  };

  function applyHide(group) {
    if (group.hidden) return;
    group.hidden = [];
    group.selectors.forEach((selector) => {
      const el = document.querySelector(selector);
      if (!el) return;
      group.hidden.push({ el, prevDisplay: el.style.display });
      el.style.setProperty("display", "none", "important");
    });
  }

  function removeHide(group) {
    if (!group.hidden) return;
    group.hidden.forEach(({ el, prevDisplay }) => {
      if (prevDisplay) {
        el.style.display = prevDisplay;
      } else {
        el.style.removeProperty("display");
      }
    });
    group.hidden = null;
  }

  function sync() {
    Object.values(groups).forEach((group) => {
      if (document.querySelector(group.when)) applyHide(group);
      else removeHide(group);
    });
  }

  // No direct enter/exit hook is exposed by fillTab.js, so this watches for
  // the same .fd-fill-active class it toggles (and captions.js's .fd-captions-on) — consistent with how
  // fillTab.js itself self-heals against class/style stripping.
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
    subtree: true,
  });

  sync();
})();
