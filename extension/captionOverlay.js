// Captions over a filled video. The layer knows nothing about any site: a
// caption source registered with FD.captionSources supplies the lines, and
// optionally a `control` that turns the site's own captions on and off (the
// bar's CC button, fillControls.js). youtubeCaptions.js is the first source.
// fillControls.js attaches and detaches the layer with the bar, so every exit
// path removes it. See Specs/20261210103806-youtube-caption-overlay/.
//
// A source: { id, matches(video), start(video, onLines) -> stop,
//   control?: { available(video), isOn(video), toggle(video),
//   onChange(video, cb) -> stop } }
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});
  if (FD.captionSources) return;

  const sources = [];
  const styledHosts = new WeakSet();
  let layer = null;
  let stopSource = null;
  let shownText = "";

  FD.captionSources = {
    register(source) {
      if (!sources.some((s) => s.id === source.id)) sources.push(source);
    },
    find(video) {
      return sources.find((s) => s.matches(video)) || null;
    },
  };

  const STYLE = [
    ".fd-captions {",
    "  position: fixed;",
    "  left: 50%;",
    "  bottom: 6vh;",
    "  z-index: 2147483646;",
    "  max-width: 80vw;",
    "  display: flex;",
    "  flex-direction: column;",
    "  align-items: center;",
    "  gap: 0.1em;",
    "  translate: -50% 0;",
    "  pointer-events: none;",
    "  font: 500 calc(var(--fd-cc-size, 1) * 3.6vh)/1.25 Roboto, Arial, sans-serif;",
    "  text-align: center;",
    "  transition: bottom 0.2s ease;",
    "}",
    // Above the bar while it shows (fillControls.js toggles is-visible).
    ".fd-controls.is-visible ~ .fd-captions {",
    "  bottom: 104px;",
    "}",
    ".fd-captions[hidden] {",
    "  display: none;",
    "}",
    ".fd-caption-line {",
    "  padding: 0 0.25em;",
    "  color: var(--fd-cc-color);",
    "  background: var(--fd-cc-bg);",
    "  white-space: pre-wrap;",
    "  text-shadow:",
    "    -0.06em -0.06em 0 var(--fd-cc-outline), 0.06em -0.06em 0 var(--fd-cc-outline),",
    "    -0.06em 0.06em 0 var(--fd-cc-outline), 0.06em 0.06em 0 var(--fd-cc-outline),",
    "    0 0 0.12em var(--fd-cc-outline);",
    "}",
  ].join("\n");

  function setLines(lines) {
    if (!layer) return;
    const text = lines.join("\n");
    if (text === shownText) return;
    shownText = text;
    layer.replaceChildren(
      ...lines.map((line) => {
        const span = document.createElement("span");
        span.className = "fd-caption-line";
        span.textContent = line;
        return span;
      })
    );
    layer.hidden = lines.length === 0;
  }

  function attachCaptions(video, shadow) {
    detachCaptions();
    const source = FD.captionSources.find(video);
    if (!source) return;

    const host = shadow.host;
    if (host && !styledHosts.has(host)) {
      FD.settings.applyCaptionStyle(host);
      styledHosts.add(host);
    }
    if (!shadow.querySelector("style[data-fd-captions]")) {
      const style = document.createElement("style");
      style.setAttribute("data-fd-captions", "");
      style.textContent = STYLE;
      shadow.appendChild(style);
    }

    layer = document.createElement("div");
    layer.className = "fd-captions";
    layer.setAttribute("data-fd-role", "captions");
    layer.setAttribute("aria-live", "polite");
    layer.setAttribute("aria-label", FD.t("controls.captions"));
    layer.hidden = true;
    shadow.appendChild(layer);
    shownText = "";
    stopSource = source.start(video, setLines);
  }

  function detachCaptions() {
    if (stopSource) stopSource();
    stopSource = null;
    if (layer) layer.remove();
    layer = null;
    shownText = "";
  }

  // The matched source's control of the site's captions, or null.
  FD.captionControl = (video) => {
    const source = FD.captionSources.find(video);
    return (source && source.control) || null;
  };

  if (FD.i18n) FD.i18n.onChange(() => layer && layer.setAttribute("aria-label", FD.t("controls.captions")));

  FD.attachCaptions = attachCaptions;
  FD.detachCaptions = detachCaptions;
})();
