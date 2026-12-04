// Follow Area: while it is on, dragging on the filled video draws a box, and
// the view pans sideways to keep the person inside it centered. fillControls.js owns
// the toggle and calls attachFollow/detachFollow with its own lifecycle;
// faceTracker.js finds the person in each frame; drag.js knows where the picture is.
// The box is only shown while drawing, unless the settings ask for it. See Specs/20261203154157-follow-area/.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const MIN_DRAG = 6; // anything shorter is a click
  const MIN_INTERVAL_MS = 66;
  const IDLE_PER_WORK = 2; // analysis rests this many times longer than it runs
  const MESSAGE_MS = 5000;
  const GIVE_UP_MS = 5000; // of searching, before the box turns red
  // The view rests while the person stays near the middle, as a camera operator
  // would do. Distances from the middle are shares of the view's width.
  const CALM_ZONE = 1 / 6; // to each side, so the middle third
  const NEAR_EDGE = 0.35; // from here the view moves at once
  const PATIENCE_MS = 500; // outside the calm zone before the view moves
  const GLIDE_MS = 350; // larger is slower
  const ARRIVED = 0.005;
  const UNREADABLE = "Follow Area can't read this video.";
  const STARTING = "Starting Follow Area…";
  const UNAVAILABLE = "Follow Area could not start.";
  const GONE = "Person lost. Draw a new box to choose them again.";
  const FOLLOWING = "Following this person.";
  const NO_FACE = "No face found. Draw a box around a person's face.";

  let active = null; // { video, shadow, onChange, box, message }
  let following = false;
  let starting = null; // the session that is being turned on
  let tracker = null;
  let analyzing = false;
  let searchedMs = 0;
  let lastAnalysis = 0;
  let hasTarget = false;
  let shown = null; // the box as drawn, easing towards the tracked one
  let drawing = null; // { pointerId, startX, startY, x, y, width, height }
  let outsideMs = 0;
  let glidingMs = 0; // 0 while the view rests
  let frameRequest = null;
  let animation = null;
  let lastAnimation = 0;
  let nextAnalysis = 0;
  let messageTimer = null;

  function injectStyle(shadow) {
    if (shadow.querySelector("[data-fd-follow-style]")) return;
    const style = document.createElement("style");
    style.setAttribute("data-fd-follow-style", "");
    style.textContent = [
      ".fd-follow-box {",
      "  position: fixed;",
      "  left: 0;",
      "  top: 0;",
      "  border: 3px solid #fff;",
      "  border-radius: 4px;",
      "  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5);",
      "  box-sizing: border-box;",
      "  pointer-events: none;",
      "}",
      ".fd-follow-box[data-state='following'] {",
      "  border-color: #2ecc71;",
      "}",
      ".fd-follow-box[data-state='searching'] {",
      "  border: 3px dashed #ff9800;",
      "}",
      ".fd-follow-box[data-state='lost'] {",
      "  border: 3px dotted #f44336;",
      "}",
      ".fd-follow-message {",
      "  position: fixed;",
      "  left: 50%;",
      "  bottom: 90px;",
      "  max-width: 80vw;",
      "  padding: 8px 12px;",
      "  background: color-mix(in srgb, var(--fd-background) var(--fd-opacity), transparent);",
      "  border-radius: 6px;",
      "  color: var(--fd-icon);",
      "  font: 13px sans-serif;",
      "  pointer-events: none;",
      "  transform: translateX(-50%);",
      "}",
      ".fd-follow-message:empty, .fd-follow-box[hidden] {",
      "  display: none;",
      "}",
    ].join("\n");
    shadow.appendChild(style);
  }

  function addElement(shadow, name) {
    const el = document.createElement("div");
    el.className = "fd-" + name;
    el.setAttribute("data-fd-role", name);
    shadow.appendChild(el);
    return el;
  }

  // Throws a SecurityError when the page may not read the video.
  function checkReadable(video) {
    const context = document.createElement("canvas").getContext("2d");
    context.drawImage(video, 0, 0, 1, 1);
    context.getImageData(0, 0, 1, 1);
  }

  function showMessage(text) {
    clearTimeout(messageTimer);
    active.message.textContent = text;
    if (text) messageTimer = setTimeout(() => showMessage(""), MESSAGE_MS);
  }

  function placeBox(state, left, top, width, height) {
    const { box } = active;
    box.hidden = false;
    box.dataset.state = state;
    box.style.width = width + "px";
    box.style.height = height + "px";
    box.style.transform = `translate(${left}px, ${top}px)`;
  }

  function clearTarget() {
    hasTarget = false;
    analyzing = false;
    shown = null;
    outsideMs = glidingMs = 0;
    cancelAnimationFrame(animation);
    animation = null;
    if (frameRequest !== null) active.video.cancelVideoFrameCallback(frameRequest);
    frameRequest = null;
    active.box.hidden = true;
  }

  function requestFrame() {
    frameRequest = active.video.requestVideoFrameCallback(onVideoFrame);
  }

  async function onVideoFrame() {
    requestFrame();
    const start = performance.now();
    if (analyzing || start < nextAnalysis) return;
    const current = tracker;
    const wasLost = current.area.lost;
    analyzing = true;
    try {
      await current.update();
    } catch (err) {
      if (tracker !== current) return;
      setFollowing(false);
      showMessage(UNREADABLE);
      return;
    } finally {
      analyzing = false;
    }
    if (tracker !== current || !hasTarget) return;
    if (!current.area.lost) {
      if (wasLost) {
        shown = current.area;
        showMessage("");
      }
      searchedMs = 0;
    } else if (searchedMs < GIVE_UP_MS) {
      // Time spent paused doesn't count.
      searchedMs += Math.min(500, start - lastAnalysis);
      if (searchedMs >= GIVE_UP_MS) showMessage(GONE);
    }
    lastAnalysis = start;
    const end = performance.now();
    nextAnalysis = Math.max(start + MIN_INTERVAL_MS, end + (end - start) * IDLE_PER_WORK);
  }

  function moveView(area, elapsed) {
    const { video } = active;
    const picture = FD.pictureRect(video);
    const view = video.offsetWidth;
    const distance = Math.abs(picture.left + area.x * picture.width - view / 2) / view;
    outsideMs = distance > CALM_ZONE ? outsideMs + elapsed : 0;
    if (area.lost) {
      outsideMs = glidingMs = 0;
    } else if (glidingMs || outsideMs >= PATIENCE_MS || distance > NEAR_EDGE) {
      glidingMs += elapsed;
      const start = Math.min(1, glidingMs / GLIDE_MS); // sets off gently
      const left = FD.panToward(video, area.x, start * (1 - Math.exp(-elapsed / GLIDE_MS)));
      if (left < view * ARRIVED) outsideMs = glidingMs = 0;
    }
  }

  function animate(now) {
    animation = requestAnimationFrame(animate);
    const elapsed = Math.min(100, now - lastAnimation);
    const ease = 1 - Math.exp(-elapsed / 120);
    lastAnimation = now;
    if (drawing && drawing.width) return; // the picture holds still while drawing

    const area = tracker.area;
    const { video } = active;
    for (const key of ["x", "y", "width", "height"]) shown[key] += (area[key] - shown[key]) * ease;
    moveView(area, elapsed);
    if (!FD.settings.current.showFollowBox) {
      active.box.hidden = true;
      return;
    }
    const picture = FD.pictureRect(video);
    const width = shown.width * picture.width;
    const height = shown.height * picture.height;
    placeBox(
      !area.lost ? "following" : searchedMs < GIVE_UP_MS ? "searching" : "lost",
      picture.left + shown.x * picture.width - width / 2,
      picture.top + shown.y * picture.height - height / 2,
      width,
      height
    );
  }

  async function selectArea({ x, y, width, height }) {
    const { video } = active;
    clearTarget();
    let next = null;
    let selected = false;
    try {
      const picture = FD.pictureRect(video);
      tracker = next = FD.createFaceTracker(video);
      selected = await next.select(
        (x + width / 2 - picture.left) / picture.width,
        (y + height / 2 - picture.top) / picture.height,
        width / picture.width,
        height / picture.height
      );
      if (tracker !== next) return; // turned off, or another box was drawn
    } catch (err) {
      if (tracker !== next) return;
      setFollowing(false);
      showMessage(UNREADABLE);
      return;
    }
    showMessage(selected ? FOLLOWING : NO_FACE);
    if (!selected) return;
    hasTarget = true;
    shown = tracker.area;
    nextAnalysis = 0;
    searchedMs = 0;
    lastAnimation = lastAnalysis = performance.now();
    animate(lastAnimation);
    requestFrame();
  }

  function hitsControls(event) {
    return event.composedPath().includes(active.shadow);
  }

  // These listen on the window, ahead of the page and of both drag-to-pan
  // implementations (drag.js on the video, redGifFill.js on the document).
  function onPointerDown(event) {
    window.removeEventListener("click", swallowClick, true);
    if (!event.isPrimary || event.button > 0 || hitsControls(event)) return;
    event.stopImmediatePropagation();
    drawing = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, width: 0 };
    try {
      active.video.setPointerCapture(event.pointerId);
    } catch (err) {
      // Ignore: capture only helps when the pointer leaves the window.
    }
  }

  function onPointerMove(event) {
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drawing.startX;
    const deltaY = event.clientY - drawing.startY;
    if (!drawing.width && Math.hypot(deltaX, deltaY) < MIN_DRAG) return;
    drawing.width = Math.max(MIN_DRAG, Math.abs(deltaX));
    drawing.height = Math.max(MIN_DRAG, Math.abs(deltaY));
    drawing.x = drawing.startX - (deltaX < 0 ? drawing.width : 0);
    drawing.y = drawing.startY - (deltaY < 0 ? drawing.height : 0);
    placeBox("drawing", drawing.x, drawing.y, drawing.width, drawing.height);
  }

  function onPointerUp(event) {
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    const drawn = drawing;
    drawing = null;
    if (!drawn.width) return;
    // The browser follows a drag with a click, which many players treat as pause.
    window.addEventListener("click", swallowClick, true);
    selectArea(drawn);
  }

  function onPointerCancel(event) {
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    drawing = null;
    if (!hasTarget) active.box.hidden = true;
  }

  function swallowClick(event) {
    window.removeEventListener("click", swallowClick, true);
    if (active && hitsControls(event)) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  }

  function onVideoReplaced() {
    setFollowing(false);
  }

  const listeners = [
    ["pointerdown", onPointerDown],
    ["pointermove", onPointerMove],
    ["pointerup", onPointerUp],
    ["pointercancel", onPointerCancel],
  ];

  async function setFollowing(on) {
    showMessage("");
    if (on) {
      const session = active;
      if (following || starting === session) return;
      starting = session;
      try {
        const wanted = await FD.showFollowHelp(session.shadow);
        if (!wanted || active !== session) return;
        showMessage(STARTING);
        await FD.loadFaceDetector(session.shadow);
      } catch (err) {
        if (active === session) showMessage(UNAVAILABLE);
        return;
      } finally {
        if (starting === session) starting = null;
      }
      if (active !== session) return;
      showMessage("");
      try {
        // Finds out now, not after a box was drawn.
        checkReadable(active.video);
      } catch (err) {
        showMessage(UNREADABLE);
        return;
      }
      listeners.forEach(([type, listener]) => window.addEventListener(type, listener, true));
      active.video.addEventListener("emptied", onVideoReplaced);
    } else {
      listeners.forEach(([type, listener]) => window.removeEventListener(type, listener, true));
      active.video.removeEventListener("emptied", onVideoReplaced);
      drawing = null;
      clearTarget();
      tracker = null;
    }
    following = on;
    active.onChange(on);
  }

  // onChange(on) reports every change, including the ones made here.
  function attachFollow(video, shadow, onChange) {
    injectStyle(shadow);
    const box = addElement(shadow, "follow-box");
    box.hidden = true;
    const message = addElement(shadow, "follow-message");
    message.setAttribute("role", "status");
    active = { video, shadow, onChange, box, message };
  }

  function detachFollow() {
    if (!active) return;
    setFollowing(false);
    window.removeEventListener("click", swallowClick, true);
    active.box.remove();
    active.message.remove();
    const help = active.shadow.querySelector('[data-fd-role="follow-help"]');
    if (help) help.remove();
    active = null;
    FD.closeFaceDetector();
  }

  FD.attachFollow = attachFollow;
  FD.detachFollow = detachFollow;
  FD.setFollowing = setFollowing;
})();
