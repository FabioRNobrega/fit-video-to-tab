// YouTube caption source for captionOverlay.js. YouTube draws captions as page
// elements, not textTracks, so this copies their text while a video is filled
// and hides YouTube's own layer (it would sit behind the filled video, sized
// for the old player box). The CC control clicks YouTube's own subtitles
// button, so YouTube keeps choosing the track and saving the preference. All
// YouTube selectors live here. See Specs/20261210103806-youtube-caption-overlay/.
(function () {
  const FD = window.__fdExt;
  if (!FD || !FD.captionSources) return;

  const PLAYER = "#movie_player";
  const CONTAINER = ".ytp-caption-window-container";
  const WINDOW = ".caption-window";
  const LINE = ".caption-visual-line";
  const SEGMENT = ".ytp-caption-segment";
  const CC_BUTTON = ".ytp-subtitles-button";

  const playerOf = (video) => video.closest(PLAYER);

  // One entry per visual line, windows in page order.
  function readLines(container) {
    const lines = [];
    container.querySelectorAll(WINDOW).forEach((win) => {
      const rows = win.querySelectorAll(LINE);
      (rows.length ? [...rows] : [win]).forEach((row) => {
        const text = [...row.querySelectorAll(SEGMENT)]
          .map((s) => s.textContent.trim())
          .filter(Boolean)
          .join(" ");
        if (text) lines.push(text);
      });
    });
    return lines;
  }

  function start(video, onLines) {
    const player = playerOf(video);
    let container = null;
    let prevVisibility = "";
    let containerObserver = null;

    const report = () => onLines(container ? readLines(container) : []);

    function useContainer(el) {
      container = el;
      prevVisibility = el.style.getPropertyValue("visibility");
      el.style.setProperty("visibility", "hidden", "important");
      containerObserver = new MutationObserver(report);
      containerObserver.observe(el, { childList: true, subtree: true, characterData: true });
      report();
    }

    // YouTube creates the container when captions first turn on, and may
    // replace it.
    const playerObserver = new MutationObserver(() => {
      const el = player.querySelector(CONTAINER);
      if (el === container) return;
      restore();
      if (el) useContainer(el);
      else report();
    });

    function restore() {
      if (containerObserver) containerObserver.disconnect();
      containerObserver = null;
      if (container) {
        if (prevVisibility) container.style.setProperty("visibility", prevVisibility);
        else container.style.removeProperty("visibility");
      }
      container = null;
    }

    const found = player.querySelector(CONTAINER);
    if (found) useContainer(found);
    playerObserver.observe(player, { childList: true, subtree: true });

    return () => {
      playerObserver.disconnect();
      restore();
    };
  }

  const ccButton = (video) => {
    const player = playerOf(video);
    return player && player.querySelector(CC_BUTTON);
  };

  const control = {
    available(video) {
      const btn = ccButton(video);
      return (
        !!btn &&
        btn.getAttribute("aria-disabled") !== "true" &&
        getComputedStyle(btn).display !== "none"
      );
    },
    isOn(video) {
      const btn = ccButton(video);
      return !!btn && btn.getAttribute("aria-pressed") === "true";
    },
    toggle(video) {
      const btn = ccButton(video);
      if (btn) btn.click();
    },
    // Only the button itself is watched: the rest of the player changes its
    // styles many times a second.
    onChange(video, callback) {
      const btn = ccButton(video);
      if (!btn) return () => {};
      const observer = new MutationObserver(callback);
      observer.observe(btn, {
        attributes: true,
        attributeFilter: ["aria-pressed", "aria-disabled", "style"],
      });
      return () => observer.disconnect();
    },
  };

  FD.captionSources.register({
    id: "youtube",
    matches: (video) => !!playerOf(video),
    start,
    control,
  });
})();
