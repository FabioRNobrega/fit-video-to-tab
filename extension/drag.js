// Drag-to-reposition for whichever single video is currently in fill mode:
// horizontal at 100% zoom, both axes when zoomed in (see
// Specs/20261203142311-zoom-slider/). Ported conceptually (not literally) from
// home/deck/Documents/Projects/video-manager's VideoFrameState.ApplyDrag +
// VerticalVideoEditor.razor's pointer wiring — see
// Specs/20260902121618-drag-to-reposition-fill-video/. Only ever
// live while a video is filled: fillTab.js calls attachDrag/detachDrag
// symmetrically with its own enter/exit lifecycle.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const DRAG_THRESHOLD = 6;

  let styleInjected = false;
  let activeVideo = null;
  let session = null; // see beginDrag

  function injectCursorStyle() {
    if (styleInjected) return;
    const style = document.createElement("style");
    style.textContent = [
      ".fd-fill-active {",
      "  cursor: grab;",
      "}",
      ".fd-redgif-video-fill {",
      "  cursor: grab;",
      "}",
      ".fd-fill-active.fd-dragging {",
      "  cursor: grabbing;",
      "}",
      ".fd-redgif-video-fill.fd-dragging {",
      "  cursor: grabbing;",
      "}",
    ].join("\n");
    document.head.appendChild(style);
    styleInjected = true;
  }

  // Same shadow-DOM scoping gap as fillTab.js's injectFillStyle: this
  // document.head stylesheet never reaches a <video> nested inside an open
  // Shadow DOM (e.g. Reddit's native player). Applying the cursor inline
  // alongside the class toggle covers that case too.
  function applyCursor(video, value) {
    video.style.setProperty("cursor", value, "important");
  }

  function currentPosition(video) {
    const [x, y] = video.style.objectPosition.split(" ").map(parseFloat);
    return { x: Number.isFinite(x) ? x : 50, y: Number.isFinite(y) ? y : 50 };
  }

  // With both properties equal, 0% shows the picture's left/top edge and 100%
  // its right/bottom edge at any zoom.
  function setPosition(video, x, y) {
    const position = x.toFixed(2) + "% " + (y === 50 ? "50%" : y.toFixed(2) + "%");
    video.style.objectPosition = position;
    video.style.transformOrigin = position;
  }

  function centerVertically(video) {
    if (video.style.objectPosition) setPosition(video, currentPosition(video).x, 50);
  }

  // Also used by redGifFill.js, which drags from the whole document. Sizes are
  // offsetWidth/offsetHeight because getBoundingClientRect() includes the zoom.
  function beginDrag(video, event) {
    if (!video.videoWidth || !video.videoHeight) return null;
    const zoom = parseFloat(video.style.scale) || 1;
    const cover = Math.max(
      video.offsetWidth / video.videoWidth,
      video.offsetHeight / video.videoHeight
    );
    return {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startPosition: currentPosition(video),
      zoomed: zoom > 1,
      overflowX: video.videoWidth * cover * zoom - video.offsetWidth,
      overflowY: video.videoHeight * cover * zoom - video.offsetHeight,
      hasMoved: false,
    };
  }

  function dragAxis(start, delta, overflow) {
    return overflow > 0 ? Math.min(100, Math.max(0, start - (delta / overflow) * 100)) : start;
  }

  function moveDrag(video, drag, event) {
    const deltaX = event.clientX - drag.startClientX;
    const deltaY = drag.zoomed ? event.clientY - drag.startClientY : 0;
    if (!drag.hasMoved) {
      if (Math.hypot(deltaX, deltaY) < DRAG_THRESHOLD) return;
      drag.hasMoved = true;
      video.classList.add("fd-dragging");
    }
    setPosition(
      video,
      dragAxis(drag.startPosition.x, deltaX, drag.overflowX),
      drag.zoomed ? dragAxis(drag.startPosition.y, deltaY, drag.overflowY) : 50
    );
  }

  function onPointerDown(event) {
    const video = event.currentTarget;
    if (!event.isPrimary || session) return;
    session = beginDrag(video, event);
    if (!session) return;
    try {
      video.setPointerCapture(event.pointerId);
    } catch (err) {
      // Ignore — capture is a best-effort reliability aid, not required.
    }
  }

  function onPointerMove(event) {
    const video = event.currentTarget;
    if (!session || session.pointerId !== event.pointerId) return;

    moveDrag(video, session, event);
    if (session.hasMoved) applyCursor(video, "grabbing");
  }

  function endSession(event) {
    const video = event.currentTarget;
    if (!session || session.pointerId !== event.pointerId) return;

    try {
      video.releasePointerCapture(event.pointerId);
    } catch (err) {
      // Ignore — pointer may already be released (e.g. pointercancel).
    }
    video.classList.remove("fd-dragging");
    applyCursor(video, "grab");
    session = null;
  }

  function attachDrag(video) {
    if (activeVideo === video) return;
    if (activeVideo) detachDrag(activeVideo);

    injectCursorStyle();
    applyCursor(video, "grab");
    // Otherwise the browser takes over vertical touch drags.
    video.style.setProperty("touch-action", "none", "important");
    video.addEventListener("pointerdown", onPointerDown);
    video.addEventListener("pointermove", onPointerMove);
    video.addEventListener("pointerup", endSession);
    video.addEventListener("pointercancel", endSession);
    video.addEventListener("pointerleave", endSession);
    activeVideo = video;
  }

  function detachDrag(video) {
    if (activeVideo !== video) return;

    video.removeEventListener("pointerdown", onPointerDown);
    video.removeEventListener("pointermove", onPointerMove);
    video.removeEventListener("pointerup", endSession);
    video.removeEventListener("pointercancel", endSession);
    video.removeEventListener("pointerleave", endSession);
    video.classList.remove("fd-dragging");
    video.style.removeProperty("cursor");
    video.style.removeProperty("touch-action");
    session = null;
    activeVideo = null;
  }

  FD.attachDrag = attachDrag;
  FD.detachDrag = detachDrag;
  FD.beginDrag = beginDrag;
  FD.moveDrag = moveDrag;
  FD.centerVertically = centerVertically;
})();
