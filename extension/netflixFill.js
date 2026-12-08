// Netflix watch-player placement, shared by direct loads and SPA navigation.
(function () {
  if (window.top !== window || location.origin !== "https://www.netflix.com") return;

  const FD = (window.__fdExt = window.__fdExt || {});
  const WATCH_PLAYER = ".watch-video";
  const CANVAS = '[data-uia="video-canvas"]';
  const BACK = '[data-uia="control-back"], [data-uia="player-back-button"], [data-uia="back-button"]';
  const INSET = 8;
  const BUTTON_SIZE = 32;
  const isWatch = () => location.pathname.startsWith("/watch/");

  function watchPlayer(video) {
    const player = video.closest(WATCH_PLAYER);
    if (!player || !isWatch()) return null;
    if (player.querySelector(`${CANVAS} video`) !== video) return null;
    return player;
  }

  function placement(video) {
    const player = watchPlayer(video);
    if (!player) return null;
    const anchor = player.querySelector(BACK);
    const back = (anchor?.closest('button, a, [role="button"]') || anchor)?.getBoundingClientRect();
    const rect = player.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const hasBackBox = back && back.width && back.height && back.right > 0 && back.bottom > 0;
    const left = hasBackBox ? back.right + INSET : Math.max(0, rect.left) + 96;
    const top = hasBackBox ? back.top + (back.height - BUTTON_SIZE) / 2 : Math.max(0, rect.top) + 24;
    // Keep the Back hit area clear even in a window too narrow for both in one row.
    if (hasBackBox && left + BUTTON_SIZE + INSET > innerWidth) {
      return { left: Math.max(INSET, back.left), top: back.bottom + INSET };
    }
    return {
      left: Math.max(INSET, Math.min(left, innerWidth - BUTTON_SIZE - INSET)),
      top: Math.max(INSET, Math.min(top, innerHeight - BUTTON_SIZE - INSET)),
    };
  }

  function watchLayout(sync) {
    const observer = new MutationObserver((changes) => {
      if (changes.some(({ target, type }) => type === "childList" || target.closest(WATCH_PLAYER))) sync();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "style", "data-uia"],
    });
    window.navigation?.addEventListener("currententrychange", sync);
    window.addEventListener("popstate", sync);
  }

  function applyStyles(element, styles) {
    for (const [property, value] of Object.entries(styles)) {
      if (element.style.getPropertyValue(property) !== value ||
          element.style.getPropertyPriority(property) !== "important") {
        element.style.setProperty(property, value, "important");
      }
    }
  }

  function fitVideo(video) {
    applyStyles(video, {
      "object-fit": "contain", "box-sizing": "border-box",
      "min-width": "0px", "min-height": "0px", "max-width": "none", "max-height": "none",
      margin: "0px", padding: "0px", border: "0px", transform: "none",
      translate: "none", rotate: "none", "clip-path": "none", "mask-image": "none",
    });
  }

  function prepareCanvas(video) {
    const player = watchPlayer(video);
    const touched = [];
    if (!player) return touched;
    for (let el = video.parentElement; el; el = el.parentElement) {
      touched.push({ el, prevCssText: el.style.cssText });
      applyStyles(el, {
        overflow: "visible", transform: "none", translate: "none",
        scale: "none", rotate: "none", filter: "none", "backdrop-filter": "none",
        perspective: "none", contain: "none", "will-change": "auto",
        "clip-path": "none", "mask-image": "none", "content-visibility": "visible",
        "container-type": "normal", isolation: "auto", "z-index": "auto",
      });
      if (el === player) break;
    }
    return touched;
  }

  // Netflix aborts (M7375) when <video>.currentTime is set; netflixSeek.js
  // seeks through the player API in the page's MAIN world instead.
  function seek(seconds) {
    window.postMessage({ type: "fd-netflix-seek", seconds }, location.origin);
  }

  FD.netflixFill = { isWatch, watchPlayer, placement, watchLayout, fitVideo, prepareCanvas, seek };
})();
