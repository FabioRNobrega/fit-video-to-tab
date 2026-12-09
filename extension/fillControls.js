// Bottom control bar shown only while a video is in fill mode: progress
// scrubber, play/pause, mute, playback speed, standard repeat, A/B loop,
// exit. A peer module to drag.js — attached/detached symmetrically with
// fillTab.js's own enter/exit lifecycle (FD.attachControls/FD.detachControls),
// never running on a video that isn't filled. See
// Specs/20260902151129-fill-mode-control-bar/ and
// Specs/20260903123733-playback-speed-control/. Icons are inline SVG (path
// data from Bootstrap Icons, MIT-licensed) — FD.ICONS is also used by
// content.js/fillTab.js for the floating fill/exit icon button.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const HIDE_DELAY_MS = 2000;

  FD.ICONS = {
    fullscreen:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 1a.5.5 0 0 0-.5.5v4a.5.5 0 0 1-1 0v-4A1.5 1.5 0 0 1 1.5 0h4a.5.5 0 0 1 0 1zM10 .5a.5.5 0 0 1 .5-.5h4A1.5 1.5 0 0 1 16 1.5v4a.5.5 0 0 1-1 0v-4a.5.5 0 0 0-.5-.5h-4a.5.5 0 0 1-.5-.5M.5 10a.5.5 0 0 1 .5.5v4a.5.5 0 0 0 .5.5h4a.5.5 0 0 1 0 1h-4A1.5 1.5 0 0 1 0 14.5v-4a.5.5 0 0 1 .5-.5m15 0a.5.5 0 0 1 .5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a.5.5 0 0 1 0-1h4a.5.5 0 0 0 .5-.5v-4a.5.5 0 0 1 .5-.5"/></svg>',
    fullscreenExit:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 0a.5.5 0 0 1 .5.5v4A1.5 1.5 0 0 1 4.5 6h-4a.5.5 0 0 1 0-1h4a.5.5 0 0 0 .5-.5v-4a.5.5 0 0 1 .5-.5m5 0a.5.5 0 0 1 .5.5v4a.5.5 0 0 0 .5.5h4a.5.5 0 0 1 0 1h-4A1.5 1.5 0 0 1 10 4.5v-4a.5.5 0 0 1 .5-.5M0 10.5a.5.5 0 0 1 .5-.5h4A1.5 1.5 0 0 1 6 11.5v4a.5.5 0 0 1-1 0v-4a.5.5 0 0 0-.5-.5h-4a.5.5 0 0 1-.5-.5m10 1a1.5 1.5 0 0 1 1.5-1.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 0-.5.5v4a.5.5 0 0 1-1 0z"/></svg>',
    volume:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M11.536 14.01A8.47 8.47 0 0 0 14.026 8a8.47 8.47 0 0 0-2.49-6.01l-.708.707A7.48 7.48 0 0 1 13.025 8c0 2.071-.84 3.946-2.197 5.303z"/><path d="M10.121 12.596A6.48 6.48 0 0 0 12.025 8a6.48 6.48 0 0 0-1.904-4.596l-.707.707A5.48 5.48 0 0 1 11.025 8a5.48 5.48 0 0 1-1.61 3.89z"/><path d="M8.707 11.182A4.5 4.5 0 0 0 10.025 8a4.5 4.5 0 0 0-1.318-3.182L8 5.525A3.5 3.5 0 0 1 9.025 8 3.5 3.5 0 0 1 8 10.475zM6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06"/></svg>',
    muted:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06m7.137 2.096a.5.5 0 0 1 0 .708L12.207 8l1.647 1.646a.5.5 0 0 1-.708.708L11.5 8.707l-1.646 1.647a.5.5 0 0 1-.708-.708L10.793 8 9.146 6.354a.5.5 0 1 1 .708-.708L11.5 7.293l1.646-1.647a.5.5 0 0 1 .708 0"/></svg>',
    play: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="m11.596 8.697-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393"/></svg>',
    pause:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 3.5A1.5 1.5 0 0 1 7 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5m5 0A1.5 1.5 0 0 1 12 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5"/></svg>',
    markerA:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M11.854 3.646a.5.5 0 0 1 0 .708L8.207 8l3.647 3.646a.5.5 0 0 1-.708.708l-4-4a.5.5 0 0 1 0-.708l4-4a.5.5 0 0 1 .708 0M4.5 1a.5.5 0 0 0-.5.5v13a.5.5 0 0 0 1 0v-13a.5.5 0 0 0-.5-.5"/></svg>',
    markerB:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M4.146 3.646a.5.5 0 0 0 0 .708L7.793 8l-3.647 3.646a.5.5 0 0 0 .708.708l4-4a.5.5 0 0 0 0-.708l-4-4a.5.5 0 0 0-.708 0M11.5 1a.5.5 0 0 1 .5.5v13a.5.5 0 0 1-1 0v-13a.5.5 0 0 1 .5-.5"/></svg>',
    skipBack:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M8.354 1.646a.5.5 0 0 1 0 .708L2.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0"/><path fill-rule="evenodd" d="M12.354 1.646a.5.5 0 0 1 0 .708L6.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0"/></svg>',
    skipForward:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M7.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L13.293 8 7.646 2.354a.5.5 0 0 1 0-.708"/><path fill-rule="evenodd" d="M3.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L9.293 8 3.646 2.354a.5.5 0 0 1 0-.708"/></svg>',
    abLoop:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M5.68 5.792 7.345 7.75 5.681 9.708a2.75 2.75 0 1 1 0-3.916ZM8 6.978 6.416 5.113l-.014-.015a3.75 3.75 0 1 0 0 5.304l.014-.015L8 8.522l1.584 1.865.014.015a3.75 3.75 0 1 0 0-5.304l-.014.015zm.656.772 1.663-1.958a2.75 2.75 0 1 1 0 3.916z"/></svg>',
    clear:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14m0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16"/><path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708"/></svg>',
    repeat:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M11 4v1.466a.25.25 0 0 0 .41.192l2.36-1.966a.25.25 0 0 0 0-.384l-2.36-1.966a.25.25 0 0 0-.41.192V3H5a5 5 0 0 0-4.48 7.223.5.5 0 0 0 .896-.446A4 4 0 0 1 5 4zm4.48 1.777a.5.5 0 0 0-.896.446A4 4 0 0 1 11 12H5.001v-1.466a.25.25 0 0 0-.41-.192l-2.36 1.966a.25.25 0 0 0 0 .384l2.36 1.966a.25.25 0 0 0 .41-.192V13h6a5 5 0 0 0 4.48-7.223Z"/><path d="M9 5.5a.5.5 0 0 0-.854-.354l-1.75 1.75a.5.5 0 1 0 .708.708L8 6.707V10.5a.5.5 0 0 0 1 0z"/></svg>',
    followArea:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 1a.5.5 0 0 0-.5.5v3a.5.5 0 0 1-1 0v-3A1.5 1.5 0 0 1 1.5 0h3a.5.5 0 0 1 0 1zM11 .5a.5.5 0 0 1 .5-.5h3A1.5 1.5 0 0 1 16 1.5v3a.5.5 0 0 1-1 0v-3a.5.5 0 0 0-.5-.5h-3a.5.5 0 0 1-.5-.5M.5 11a.5.5 0 0 1 .5.5v3a.5.5 0 0 0 .5.5h3a.5.5 0 0 1 0 1h-3A1.5 1.5 0 0 1 0 14.5v-3a.5.5 0 0 1 .5-.5m15 0a.5.5 0 0 1 .5.5v3a1.5 1.5 0 0 1-1.5 1.5h-3a.5.5 0 0 1 0-1h3a.5.5 0 0 0 .5-.5v-3a.5.5 0 0 1 .5-.5"/><path d="M3 14s-1 0-1-1 1-4 6-4 6 3 6 4-1 1-1 1zm8-9a3 3 0 1 1-6 0 3 3 0 0 1 6 0"/></svg>',
    brightness:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6m0 1a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 0a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 0m0 13a.5.5 0 0 1 .5.5v2a.5.5 0 0 1-1 0v-2A.5.5 0 0 1 8 13m8-5a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2a.5.5 0 0 1 .5.5M3 8a.5.5 0 0 1-.5.5h-2a.5.5 0 0 1 0-1h2A.5.5 0 0 1 3 8m10.657-5.657a.5.5 0 0 1 0 .707l-1.414 1.415a.5.5 0 1 1-.707-.708l1.414-1.414a.5.5 0 0 1 .707 0m-9.193 9.193a.5.5 0 0 1 0 .707L3.05 13.657a.5.5 0 0 1-.707-.707l1.414-1.414a.5.5 0 0 1 .707 0m9.193 2.121a.5.5 0 0 1-.707 0l-1.414-1.414a.5.5 0 0 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .707M4.464 4.465a.5.5 0 0 1-.707 0L2.343 3.05a.5.5 0 1 1 .707-.707l1.414 1.414a.5.5 0 0 1 0 .708"/></svg>',
    zoom:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M6.5 12a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11M13 6.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0"/><path d="M10.344 11.742q.044.06.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1 1 0 0 0-.115-.1 6.5 6.5 0 0 1-1.398 1.4z"/><path fill-rule="evenodd" d="M6.5 3a.5.5 0 0 1 .5.5V6h2.5a.5.5 0 0 1 0 1H7v2.5a.5.5 0 0 1-1 0V7H3.5a.5.5 0 0 1 0-1H6V3.5a.5.5 0 0 1 .5-.5"/></svg>',
    saturation:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M7.21.8C7.69.295 8 0 8 0q.164.544.371 1.038c.812 1.946 2.073 3.35 3.197 4.6C12.878 7.096 14 8.345 14 10a6 6 0 0 1-12 0C2 6.668 5.58 2.517 7.21.8m.413 1.021A31 31 0 0 0 5.794 3.99c-.726.95-1.436 2.008-1.96 3.07C3.304 8.133 3 9.138 3 10c0 0 2.5 1.5 5 .5s5-.5 5-.5c0-1.201-.796-2.157-2.181-3.7l-.03-.032C9.75 5.11 8.5 3.72 7.623 1.82z"/><path fill-rule="evenodd" d="M4.553 7.776c.82-1.641 1.717-2.753 2.093-3.13l.708.708c-.29.29-1.128 1.311-1.907 2.87z"/></svg>',
    // Bootstrap Icons "badge-cc".
    captions:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M3.708 7.755c0-1.111.488-1.753 1.319-1.753.681 0 1.138.47 1.186 1.107H7.36V7c-.052-1.186-1.024-2-2.342-2C3.414 5 2.5 6.05 2.5 7.751v.747c0 1.7.905 2.73 2.518 2.73 1.314 0 2.285-.792 2.342-1.939v-.114H6.213c-.048.615-.496 1.05-1.186 1.05-.84 0-1.319-.62-1.319-1.727zm6.14 0c0-1.111.488-1.753 1.318-1.753.682 0 1.139.47 1.187 1.107H13.5V7c-.053-1.186-1.024-2-2.342-2C9.554 5 8.640 6.05 8.640 7.751v.747c0 1.7.905 2.73 2.518 2.73 1.314 0 2.285-.792 2.342-1.939v-.114h-1.147c-.048.615-.497 1.05-1.187 1.05-.839 0-1.318-.62-1.318-1.727z"/><path d="M14 3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM2 2a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z"/></svg>',
  };

  let styleInjected = false;
  let activeVideo = null;
  let isNetflix = false;
  let bar = null;
  let rails = []; // brightness (left), saturation (right) and zoom (top)
  let elements = null;
  let loopMode = "none"; // "none" | "repeat" | "ab"
  let markerA = null;
  let markerB = null;
  let isDraggingScrub = false;
  let isOverControls = false; // pointer is over the bar or a rail
  let hideTimer = null;
  let videoHandlers = null; // { onPlayPause, onTimeUpdate, onDuration, onVolume }
  let controlHandlers = null;
  let captionShadow = null;

  function injectStyle(shadow) {
    if (styleInjected) return;
    const style = document.createElement("style");
    style.textContent = [
      ".fd-controls {",
      "  position: fixed;",
      "  left: 12px;",
      "  right: 12px;",
      "  bottom: 12px;",
      "  z-index: 2147483647;",
      "  display: flex;",
      "  flex-direction: column;",
      "  gap: 6px;",
      "  padding: 10px 14px;",
      "  background: color-mix(in srgb, var(--fd-background) var(--fd-opacity), transparent);",
      "  border: 1px solid var(--fd-border);",
      "  border-radius: 6px;",
      "  font: 12px sans-serif;",
      "  opacity: 0;",
      "  pointer-events: none;",
      "  transition: opacity 0.2s ease;",
      "  box-sizing: border-box;",
      "}",
      ".fd-controls.is-visible {",
      "  opacity: 1;",
      "  pointer-events: auto;",
      "}",
      ".fd-time {",
      "  color: var(--fd-icon);",
      "  font-variant-numeric: tabular-nums;",
      "  white-space: nowrap;",
      "}",
      ".fd-time-duration::before {",
      "  content: '/ ';",
      "}",
      ".fd-time[hidden] {",
      "  display: none;",
      "}",
      ".fd-scrub-wrap {",
      "  position: relative;",
      "}",
      ".fd-scrub {",
      "  display: block;",
      "  width: 100%;",
      "  margin: 0;",
      "  accent-color: var(--fd-icon);",
      "}",
      ".fd-marker {",
      "  position: absolute;",
      "  top: 0;",
      "  bottom: 0;",
      "  width: 2px;",
      "  pointer-events: none;",
      "  z-index: 1;",
      "  transform: translateX(-50%);",
      "}",
      ".fd-marker[hidden] {",
      "  display: none;",
      "}",
      ".fd-marker-a {",
      "  background: #2ecc71;",
      "}",
      ".fd-marker-b {",
      "  background: #f1c40f;",
      "}",
      ".fd-controls-row {",
      "  display: flex;",
      "  align-items: center;",
      "  gap: 4px;",
      "}",
      ".fd-spacer {",
      "  flex: 1 1 auto;",
      "}",
      ".fd-ctrl-btn {",
      "  display: flex;",
      "  align-items: center;",
      "  justify-content: center;",
      "  width: 28px;",
      "  height: 28px;",
      "  background: transparent;",
      "  border: none;",
      "  color: var(--fd-icon);",
      "  cursor: pointer;",
      "  border-radius: 4px;",
      "  padding: 0;",
      "  font-size: 14px;",
      "}",
      ".fd-ctrl-btn:hover {",
      "  background: color-mix(in srgb, var(--fd-icon) 15%, transparent);",
      "}",
      ".fd-ctrl-btn.is-active {",
      "  background: color-mix(in srgb, var(--fd-icon) 30%, transparent);",
      "}",
      ".fd-ctrl-btn[disabled] {",
      "  opacity: 0.35;",
      "  cursor: default;",
      "  pointer-events: none;",
      "}",
      ".fd-ctrl-btn[hidden] {",
      "  display: none;",
      "}",
      ".fd-ctrl-btn svg {",
      "  width: 16px;",
      "  height: 16px;",
      "}",
      ".fd-speed {",
      "  height: 28px;",
      "  background: transparent;",
      "  border: 1px solid color-mix(in srgb, var(--fd-icon) 40%, transparent);",
      "  color: var(--fd-icon);",
      "  cursor: pointer;",
      "  border-radius: 4px;",
      "  padding: 0 4px;",
      "  font: inherit;",
      "}",
      ".fd-speed:hover {",
      "  background: color-mix(in srgb, var(--fd-icon) 15%, transparent);",
      "}",
      ".fd-speed option {",
      "  color: #000;",
      "}",
      ".fd-picture-rail {",
      "  position: fixed;",
      "  top: 50%;",
      "  z-index: 2147483647;",
      "  display: flex;",
      "  flex-direction: column;",
      "  align-items: center;",
      "  gap: 8px;",
      "  width: 38px;",
      "  min-height: 208px;",
      "  padding: 10px 6px;",
      "  background: color-mix(in srgb, var(--fd-background) var(--fd-opacity), transparent);",
      "  border: 1px solid var(--fd-border);",
      "  border-radius: 6px;",
      "  color: var(--fd-icon);",
      "  font: 11px sans-serif;",
      "  opacity: 0;",
      "  pointer-events: none;",
      "  transform: translateY(-50%);",
      "  transition: opacity 0.2s ease;",
      "  box-sizing: border-box;",
      "}",
      ".fd-rail-left {",
      "  left: 12px;",
      "}",
      ".fd-rail-right {",
      "  right: 12px;",
      "}",
      ".fd-picture-rail.is-visible {",
      "  opacity: 1;",
      "  pointer-events: auto;",
      "}",
      ".fd-picture-range {",
      "  width: 140px;",
      "  margin: 56px 0;",
      "  accent-color: var(--fd-icon);",
      "  transform: rotate(-90deg);",
      "}",
      ".fd-picture-value {",
      "  line-height: 1;",
      "  white-space: nowrap;",
      "}",
      ".fd-rail-top {",
      "  top: 12px;",
      "  left: 50%;",
      "  flex-direction: row;",
      "  width: auto;",
      "  min-height: 0;",
      "  padding: 6px 10px;",
      "  transform: translateX(-50%);",
      "}",
      ".fd-rail-top .fd-picture-range {",
      "  margin: 0;",
      "  transform: none;",
      "}",
      ".fd-rail-top .fd-picture-value {",
      "  min-width: 30px;",
      "  text-align: right;",
      "}",
      ".fd-picture-reset {",
      "  flex: 0 0 auto;",
      "}",
    ].join("\n");
    shadow.appendChild(style);
    styleInjected = true;
  }

  function durationKnown() {
    return (
      !!activeVideo &&
      Number.isFinite(activeVideo.duration) &&
      activeVideo.duration > 0
    );
  }

  // m:ss below one hour, h:mm:ss from one hour.
  function formatTime(seconds) {
    const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole / 60) % 60;
    const rest = String(whole % 60).padStart(2, "0");
    return hours > 0
      ? hours + ":" + String(minutes).padStart(2, "0") + ":" + rest
      : minutes + ":" + rest;
  }

  function updateElapsed() {
    elements.timeElapsed.textContent = formatTime(activeVideo.currentTime);
  }

  function refreshMarkerAvailability() {
    const known = durationKnown();
    elements.markerA.disabled = !known;
    elements.markerB.disabled = !known;
    elements.skipBack.disabled = !known;
    elements.skipForward.disabled = !known;
  }

  function refreshLoopButtons() {
    const validRange = markerA !== null && markerB !== null && markerA < markerB;
    elements.abLoop.disabled = !validRange;
    elements.clearLoop.disabled = markerA === null && markerB === null;
  }

  function positionMarkerIndicator(el, time) {
    if (time === null || !durationKnown()) {
      el.hidden = true;
      return;
    }
    const pct = Math.min(100, Math.max(0, (time / activeVideo.duration) * 100));
    el.style.left = pct + "%";
    el.hidden = false;
  }

  function refreshMarkerIndicators() {
    positionMarkerIndicator(elements.markerAIndicator, markerA);
    positionMarkerIndicator(elements.markerBIndicator, markerB);
  }

  function setLoopMode(mode) {
    loopMode = mode;
    activeVideo.loop = mode === "repeat";
    elements.repeat.classList.toggle("is-active", mode === "repeat");
    elements.abLoop.classList.toggle("is-active", mode === "ab");
  }

  function toggleRepeat() {
    setLoopMode(loopMode === "repeat" ? "none" : "repeat");
  }

  function toggleAbLoop() {
    if (elements.abLoop.disabled) return;
    setLoopMode(loopMode === "ab" ? "none" : "ab");
  }

  function setMarkerA() {
    if (!durationKnown()) return;
    markerA = activeVideo.currentTime;
    positionMarkerIndicator(elements.markerAIndicator, markerA);
    refreshLoopButtons();
  }

  function setMarkerB() {
    if (!durationKnown()) return;
    markerB = activeVideo.currentTime;
    positionMarkerIndicator(elements.markerBIndicator, markerB);
    refreshLoopButtons();
  }

  function clearLoopPoints() {
    markerA = null;
    markerB = null;
    elements.markerAIndicator.hidden = true;
    elements.markerBIndicator.hidden = true;
    if (loopMode === "ab") setLoopMode("none");
    refreshLoopButtons();
  }

  function updatePlayPauseIcon() {
    const paused = activeVideo.paused;
    elements.playPause.innerHTML = paused ? FD.ICONS.play : FD.ICONS.pause;
    elements.playPause.setAttribute("aria-label", FD.t(paused ? "controls.play" : "controls.pause"));
  }

  function updateMuteIcon() {
    const { muted } = activeVideo;
    elements.mute.innerHTML = muted ? FD.ICONS.muted : FD.ICONS.volume;
    elements.mute.setAttribute("aria-label", FD.t(muted ? "controls.unmute" : "controls.mute"));
  }

  function updateFollowArea(on) {
    elements.followArea.classList.toggle("is-active", on);
    elements.followArea.setAttribute("aria-pressed", String(on));
    elements.followArea.title = FD.t(on ? "controls.followOff" : "controls.followOn");
  }

  function updateCaptions(on) {
    if (!elements) return;
    elements.captions.classList.toggle("is-active", on);
    elements.captions.setAttribute("aria-pressed", String(on));
    elements.captions.title = FD.t(on ? "controls.captionsOff" : "controls.captionsOn");
    elements.captionLanguage.hidden = !on;
    elements.captionLanguage.value = FD.settings.current.captionLanguage;
  }

  // Text that doesn't change with the video's state, in the interface language.
  const STATIC_LABELS = {
    scrub: "controls.position",
    speed: "controls.speed",
    skipBack: "controls.back",
    skipForward: "controls.forward",
    repeat: "controls.repeat",
    markerA: "controls.markerA",
    markerB: "controls.markerB",
    abLoop: "controls.abLoop",
    clearLoop: "controls.clearLoop",
    captions: "controls.captions",
    captionLanguage: "popup.spokenLanguage",
    followArea: "controls.followArea",
    exit: "controls.exit",
    saturation: "controls.saturation",
    brightness: "controls.brightness",
    zoom: "controls.zoom",
    saturationReset: "controls.reset.saturation",
    brightnessReset: "controls.reset.brightness",
    zoomReset: "controls.reset.zoom",
  };

  function applyLabels() {
    for (const [name, key] of Object.entries(STATIC_LABELS)) {
      elements[name].setAttribute("aria-label", FD.t(key));
    }
    for (const name of ["captionLanguage", "saturationReset", "brightnessReset", "zoomReset"]) {
      elements[name].title = FD.t(STATIC_LABELS[name]);
    }
    updatePlayPauseIcon();
    updateMuteIcon();
    updateFollowArea(elements.followArea.getAttribute("aria-pressed") === "true");
    elements.captions.title = FD.t(
      elements.captions.getAttribute("aria-pressed") === "true" ? "controls.captionsOff" : "controls.captionsOn"
    );
  }

  // The first time, a dialog says how to choose the spoken language.
  async function toggleCaptions() {
    const turningOn = elements.captions.getAttribute("aria-pressed") !== "true";
    const video = activeVideo;
    if (turningOn && !(await FD.showCaptionHelp(captionShadow))) return;
    if (!elements || activeVideo !== video) return;
    FD.toggleCaptions(video, captionShadow, updateCaptions);
  }

  // Also becomes the language captions start in next time.
  function changeCaptionLanguage() {
    const language = elements.captionLanguage.value;
    FD.settings.save({ captionLanguage: language });
    FD.setCaptionLanguage(language);
  }

  function toggleFollowArea() {
    FD.setFollowing(elements.followArea.getAttribute("aria-pressed") !== "true");
  }

  function updateSpeedSelect() {
    elements.speed.value = String(activeVideo.playbackRate);
  }

  function syncDuration() {
    const known = durationKnown();
    elements.scrub.max = known ? activeVideo.duration : 0;
    elements.scrub.disabled = !known;
    // Live streams have no finite duration, so only elapsed time is shown.
    elements.timeDuration.hidden = !known;
    elements.timeDuration.textContent = known ? formatTime(activeVideo.duration) : "";
    if (!isDraggingScrub) elements.scrub.value = activeVideo.currentTime;
    updateElapsed();
    refreshMarkerAvailability();
    refreshMarkerIndicators();
  }

  // Netflix aborts (M7375) when currentTime is set directly.
  function seek(video, target) {
    if (isNetflix) FD.netflixFill.seek(target);
    else video.currentTime = target;
  }

  function onTimeUpdate() {
    updateElapsed();
    if (!isDraggingScrub) elements.scrub.value = activeVideo.currentTime;
    if (loopMode === "ab" && markerB !== null && activeVideo.currentTime >= markerB) {
      seek(activeVideo, markerA);
    }
  }

  function showBar() {
    bar.classList.add("is-visible");
    rails.forEach((rail) => rail.classList.add("is-visible"));
  }

  function hideBar() {
    bar.classList.remove("is-visible");
    rails.forEach((rail) => rail.classList.remove("is-visible"));
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!isDraggingScrub && !isOverControls) hideBar();
    }, HIDE_DELAY_MS);
  }

  function onActivity() {
    showBar();
    scheduleHide();
  }

  function onControlsEnter() {
    isOverControls = true;
    onActivity();
  }

  function onControlsLeave() {
    isOverControls = false;
    scheduleHide();
  }

  function buildBar(shadow) {
    const el = document.createElement("div");
    el.className = "fd-controls";
    el.innerHTML = [
      '<div class="fd-scrub-wrap">',
      '<span class="fd-marker fd-marker-a" data-fd-role="marker-a-indicator" hidden></span>',
      '<span class="fd-marker fd-marker-b" data-fd-role="marker-b-indicator" hidden></span>',
      '<input type="range" class="fd-scrub" data-fd-role="scrub" min="0" max="0" step="0.01" value="0" aria-label="Playback position" />',
      "</div>",
      '<div class="fd-controls-row">',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="play-pause" aria-label="Play"></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="mute" aria-label="Mute"></button>',
      '<select class="fd-speed" data-fd-role="speed" aria-label="Playback speed">',
      '<option value="0.25">0.25x</option>',
      '<option value="0.5">0.5x</option>',
      '<option value="0.7">0.7x</option>',
      '<option value="0.8">0.8x</option>',
      '<option value="0.9">0.9x</option>',
      '<option value="1" selected>1x</option>',
      '<option value="1.1">1.1x</option>',
      '<option value="1.2">1.2x</option>',
      '<option value="1.3">1.3x</option>',
      '<option value="1.5">1.5x</option>',
      '<option value="2">2x</option>',
      "</select>",
      '<button type="button" class="fd-ctrl-btn" data-fd-role="skip-back" aria-label="Back 10 seconds" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="skip-forward" aria-label="Forward 10 seconds" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="repeat" aria-label="Repeat current video"></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="marker-a" aria-label="Set point A" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="marker-b" aria-label="Set point B" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="ab-loop" aria-label="Loop between A and B" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="clear-loop" aria-label="Clear loop points" disabled></button>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="captions" aria-label="Captions" title="Turn on captions" aria-pressed="false" hidden></button>',
      '<select class="fd-speed" data-fd-role="caption-language" aria-label="Spoken language" title="Spoken language" hidden>',
      '<option value="en">EN</option>',
      '<option value="ja">JA</option>',
      '<option value="es">ES</option>',
      '<option value="pt">PT</option>',
      "</select>",
      '<button type="button" class="fd-ctrl-btn" data-fd-role="follow-area" aria-label="Follow Area" title="Enable Face Tracking" aria-pressed="false" hidden></button>',
      '<span class="fd-spacer"></span>',
      '<span class="fd-time" data-fd-role="time-elapsed">0:00</span>',
      '<span class="fd-time fd-time-duration" data-fd-role="time-duration" hidden></span>',
      '<button type="button" class="fd-ctrl-btn" data-fd-role="exit" aria-label="Exit fill mode"></button>',
      "</div>",
    ].join("");
    shadow.appendChild(el);
    return el;
  }

  // name is "saturation", "brightness" or "zoom": it is the data-fd-role prefix and
  // the FD.ICONS key of the reset button.
  function buildPictureRail(shadow, name, side, min, max) {
    const el = document.createElement("div");
    el.className = "fd-picture-rail fd-rail-" + side;
    el.setAttribute("data-fd-role", name + "-rail");
    const label = name[0].toUpperCase() + name.slice(1);
    el.innerHTML = [
      `<button type="button" class="fd-ctrl-btn fd-picture-reset" data-fd-role="${name}-reset" aria-label="Reset ${name}" title="Reset ${name}">${FD.ICONS[name]}</button>`,
      `<input type="range" class="fd-picture-range" data-fd-role="${name}" min="${min}" max="${max}" step="1" aria-label="${label}" />`,
      `<span class="fd-picture-value" data-fd-role="${name}-value"></span>`,
    ].join("");
    shadow.appendChild(el);
    return el;
  }

  function applyPicture() {
    const saturation = elements.saturation.value;
    const brightness = elements.brightness.value;
    activeVideo.style.filter =
      "saturate(" + saturation + "%)" +
      (brightness === "100" ? "" : " brightness(" + brightness + "%)");
    elements.saturationValue.textContent = saturation + "%";
    elements.brightnessValue.textContent = brightness + "%";
  }

  // drag.js, which repositions the zoomed picture, isn't loaded in Imgur and
  // Streamable frames.
  function applyZoom() {
    const zoom = elements.zoom.value;
    activeVideo.style.scale = zoom === "100" ? "" : String(zoom / 100);
    if (zoom === "100" && FD.centerVertically) FD.centerVertically(activeVideo);
    elements.zoomValue.textContent = zoom + "%";
  }

  function attachControls(video, controls) {
    if (activeVideo === video) return;
    if (activeVideo) detachControls(activeVideo);

    const shadow = controls && controls.shadowRoot;
    if (!shadow) return;

    injectStyle(shadow);

    activeVideo = video;
    isNetflix = !!FD.netflixFill?.watchPlayer(video);
    loopMode = "none";
    markerA = null;
    markerB = null;
    isDraggingScrub = false;
    video.playbackRate = 1;
    // Without a user gesture on the page (Instagram's automatic fill), the
    // browser may pause a video that gets unmuted.
    const defaults = FD.settings.current;
    video.muted = defaults.startMuted || !navigator.userActivation.hasBeenActive;

    // Not loaded in Imgur and Streamable frames, which can't pan the video. It
    // goes first so the bar is drawn above its square.
    if (FD.attachFollow) FD.attachFollow(video, shadow, updateFollowArea);
    bar = buildBar(shadow);
    const brightnessRail = buildPictureRail(shadow, "brightness", "left", 0, 200);
    const saturationRail = buildPictureRail(shadow, "saturation", "right", 0, 300);
    const zoomRail = buildPictureRail(shadow, "zoom", "top", 100, 300);
    rails = [brightnessRail, saturationRail, zoomRail];
    elements = {
      scrub: bar.querySelector('[data-fd-role="scrub"]'),
      timeElapsed: bar.querySelector('[data-fd-role="time-elapsed"]'),
      timeDuration: bar.querySelector('[data-fd-role="time-duration"]'),
      markerAIndicator: bar.querySelector('[data-fd-role="marker-a-indicator"]'),
      markerBIndicator: bar.querySelector('[data-fd-role="marker-b-indicator"]'),
      playPause: bar.querySelector('[data-fd-role="play-pause"]'),
      mute: bar.querySelector('[data-fd-role="mute"]'),
      speed: bar.querySelector('[data-fd-role="speed"]'),
      skipBack: bar.querySelector('[data-fd-role="skip-back"]'),
      skipForward: bar.querySelector('[data-fd-role="skip-forward"]'),
      repeat: bar.querySelector('[data-fd-role="repeat"]'),
      markerA: bar.querySelector('[data-fd-role="marker-a"]'),
      markerB: bar.querySelector('[data-fd-role="marker-b"]'),
      abLoop: bar.querySelector('[data-fd-role="ab-loop"]'),
      clearLoop: bar.querySelector('[data-fd-role="clear-loop"]'),
      followArea: bar.querySelector('[data-fd-role="follow-area"]'),
      captions: bar.querySelector('[data-fd-role="captions"]'),
      captionLanguage: bar.querySelector('[data-fd-role="caption-language"]'),
      exit: bar.querySelector('[data-fd-role="exit"]'),
      saturationReset: saturationRail.querySelector('[data-fd-role="saturation-reset"]'),
      saturation: saturationRail.querySelector('[data-fd-role="saturation"]'),
      saturationValue: saturationRail.querySelector('[data-fd-role="saturation-value"]'),
      brightnessReset: brightnessRail.querySelector('[data-fd-role="brightness-reset"]'),
      brightness: brightnessRail.querySelector('[data-fd-role="brightness"]'),
      brightnessValue: brightnessRail.querySelector('[data-fd-role="brightness-value"]'),
      zoomReset: zoomRail.querySelector('[data-fd-role="zoom-reset"]'),
      zoom: zoomRail.querySelector('[data-fd-role="zoom"]'),
      zoomValue: zoomRail.querySelector('[data-fd-role="zoom-value"]'),
    };

    elements.repeat.innerHTML = FD.ICONS.repeat;
    elements.skipBack.innerHTML = FD.ICONS.skipBack;
    elements.skipForward.innerHTML = FD.ICONS.skipForward;
    elements.markerA.innerHTML = FD.ICONS.markerA;
    elements.markerB.innerHTML = FD.ICONS.markerB;
    elements.abLoop.innerHTML = FD.ICONS.abLoop;
    elements.clearLoop.innerHTML = FD.ICONS.clear;
    elements.followArea.innerHTML = FD.ICONS.followArea;
    elements.followArea.hidden = !FD.attachFollow;
    // Only the <all_urls> entry loads captions.js.
    elements.captions.innerHTML = FD.ICONS.captions;
    elements.captions.hidden = !FD.toggleCaptions;
    captionShadow = shadow;
    elements.exit.innerHTML = FD.ICONS.fullscreenExit;
    applyLabels();
    updateSpeedSelect();
    elements.saturation.value = defaults.saturation;
    elements.brightness.value = defaults.brightness;
    applyPicture();
    elements.zoom.value = defaults.zoom;
    applyZoom();
    syncDuration();
    refreshLoopButtons();
    // Before the first choice, ask for the interface language over the video.
    if (defaults.uiLanguage === null && FD.showLanguagePicker) FD.showLanguagePicker(shadow);

    videoHandlers = {
      onPlayPause: updatePlayPauseIcon,
      onVolume: updateMuteIcon,
      onRateChange: updateSpeedSelect,
      onTimeUpdate,
      onDuration: syncDuration,
    };
    video.addEventListener("play", videoHandlers.onPlayPause);
    video.addEventListener("pause", videoHandlers.onPlayPause);
    video.addEventListener("volumechange", videoHandlers.onVolume);
    video.addEventListener("ratechange", videoHandlers.onRateChange);
    video.addEventListener("timeupdate", videoHandlers.onTimeUpdate);
    video.addEventListener("loadedmetadata", videoHandlers.onDuration);
    video.addEventListener("durationchange", videoHandlers.onDuration);

    video.addEventListener("pointermove", onActivity);
    video.addEventListener("mousemove", onActivity);
    // Netflix can receive pointer input on a native layer above the video.
    if (isNetflix) {
      window.addEventListener("pointermove", onActivity, true);
    }
    bar.addEventListener("pointermove", onActivity);
    bar.addEventListener("mousemove", onActivity);
    bar.addEventListener("pointerenter", onControlsEnter);
    bar.addEventListener("pointerleave", onControlsLeave);
    rails.forEach((rail) => {
      rail.addEventListener("pointermove", onActivity);
      rail.addEventListener("mousemove", onActivity);
      rail.addEventListener("pointerenter", onControlsEnter);
      rail.addEventListener("pointerleave", onControlsLeave);
    });

    controlHandlers = {
      onScrubPointerDown: () => {
        isDraggingScrub = true;
        clearTimeout(hideTimer);
        showBar();
      },
      onScrubInput: () => {
        seek(video, Number(elements.scrub.value));
        updateElapsed();
      },
      onScrubEnd: () => {
        if (!isDraggingScrub) return;
        isDraggingScrub = false;
        scheduleHide();
      },
      onPlayPauseClick: () => {
        if (video.paused) video.play();
        else video.pause();
      },
      onMuteClick: () => {
        video.muted = !video.muted;
      },
      onSpeedChange: () => {
        video.playbackRate = Number(elements.speed.value);
      },
      onSkipBackClick: () => {
        seek(video, Math.max(0, video.currentTime - 10));
      },
      onSkipForwardClick: () => {
        const target = durationKnown()
          ? Math.min(video.duration, video.currentTime + 10)
          : video.currentTime + 10;
        seek(video, target);
      },
      onSaturationResetClick: () => {
        elements.saturation.value = "100";
        applyPicture();
      },
      onBrightnessResetClick: () => {
        elements.brightness.value = "100";
        applyPicture();
      },
      onZoomResetClick: () => {
        elements.zoom.value = "100";
        applyZoom();
      },
      onExitClick: () => {
        if (FD.onFillControlExit) FD.onFillControlExit(activeVideo);
        if (controls.onExit) controls.onExit();
      },
    };

    elements.scrub.addEventListener("pointerdown", controlHandlers.onScrubPointerDown);
    elements.scrub.addEventListener("input", controlHandlers.onScrubInput);
    elements.scrub.addEventListener("pointerup", controlHandlers.onScrubEnd);
    elements.scrub.addEventListener("pointercancel", controlHandlers.onScrubEnd);
    elements.playPause.addEventListener("click", controlHandlers.onPlayPauseClick);
    elements.mute.addEventListener("click", controlHandlers.onMuteClick);
    elements.speed.addEventListener("change", controlHandlers.onSpeedChange);
    elements.skipBack.addEventListener("click", controlHandlers.onSkipBackClick);
    elements.skipForward.addEventListener("click", controlHandlers.onSkipForwardClick);
    elements.repeat.addEventListener("click", toggleRepeat);
    elements.markerA.addEventListener("click", setMarkerA);
    elements.markerB.addEventListener("click", setMarkerB);
    elements.abLoop.addEventListener("click", toggleAbLoop);
    elements.clearLoop.addEventListener("click", clearLoopPoints);
    elements.followArea.addEventListener("click", toggleFollowArea);
    elements.captions.addEventListener("click", toggleCaptions);
    elements.captionLanguage.addEventListener("change", changeCaptionLanguage);
    elements.saturation.addEventListener("input", applyPicture);
    elements.saturationReset.addEventListener(
      "click",
      controlHandlers.onSaturationResetClick
    );
    elements.brightness.addEventListener("input", applyPicture);
    elements.brightnessReset.addEventListener(
      "click",
      controlHandlers.onBrightnessResetClick
    );
    elements.zoom.addEventListener("input", applyZoom);
    elements.zoomReset.addEventListener("click", controlHandlers.onZoomResetClick);
    // The exit action is caller-supplied (controls.onExit) rather than
    // hardcoded to FD.toggleFill, since fillControls.js is also reused by
    // redditFill.js's embed-iframe frame, where FD.toggleFill (fillTab.js)
    // isn't loaded at all — see extension/redditFill.js.
    elements.exit.addEventListener("click", controlHandlers.onExitClick);
  }

  function detachControls(video) {
    if (activeVideo !== video) return;

    clearTimeout(hideTimer);
    hideTimer = null;
    if (FD.detachFollow) FD.detachFollow();
    if (FD.stopCaptions) FD.stopCaptions(video);

    video.removeEventListener("play", videoHandlers.onPlayPause);
    video.removeEventListener("pause", videoHandlers.onPlayPause);
    video.removeEventListener("volumechange", videoHandlers.onVolume);
    video.removeEventListener("ratechange", videoHandlers.onRateChange);
    video.removeEventListener("timeupdate", videoHandlers.onTimeUpdate);
    video.removeEventListener("loadedmetadata", videoHandlers.onDuration);
    video.removeEventListener("durationchange", videoHandlers.onDuration);
    isNetflix = false;
    video.removeEventListener("pointermove", onActivity);
    video.removeEventListener("mousemove", onActivity);
    window.removeEventListener("pointermove", onActivity, true);

    bar.removeEventListener("pointermove", onActivity);
    bar.removeEventListener("mousemove", onActivity);
    bar.removeEventListener("pointerenter", onControlsEnter);
    bar.removeEventListener("pointerleave", onControlsLeave);
    elements.scrub.removeEventListener("pointerdown", controlHandlers.onScrubPointerDown);
    elements.scrub.removeEventListener("input", controlHandlers.onScrubInput);
    elements.scrub.removeEventListener("pointerup", controlHandlers.onScrubEnd);
    elements.scrub.removeEventListener("pointercancel", controlHandlers.onScrubEnd);
    elements.playPause.removeEventListener("click", controlHandlers.onPlayPauseClick);
    elements.mute.removeEventListener("click", controlHandlers.onMuteClick);
    elements.speed.removeEventListener("change", controlHandlers.onSpeedChange);
    elements.skipBack.removeEventListener("click", controlHandlers.onSkipBackClick);
    elements.skipForward.removeEventListener("click", controlHandlers.onSkipForwardClick);
    elements.repeat.removeEventListener("click", toggleRepeat);
    elements.markerA.removeEventListener("click", setMarkerA);
    elements.markerB.removeEventListener("click", setMarkerB);
    elements.abLoop.removeEventListener("click", toggleAbLoop);
    elements.clearLoop.removeEventListener("click", clearLoopPoints);
    elements.followArea.removeEventListener("click", toggleFollowArea);
    elements.captions.removeEventListener("click", toggleCaptions);
    elements.captionLanguage.removeEventListener("change", changeCaptionLanguage);
    elements.saturation.removeEventListener("input", applyPicture);
    elements.saturationReset.removeEventListener(
      "click",
      controlHandlers.onSaturationResetClick
    );
    elements.brightness.removeEventListener("input", applyPicture);
    elements.brightnessReset.removeEventListener(
      "click",
      controlHandlers.onBrightnessResetClick
    );
    elements.zoom.removeEventListener("input", applyZoom);
    elements.zoomReset.removeEventListener("click", controlHandlers.onZoomResetClick);
    elements.exit.removeEventListener("click", controlHandlers.onExitClick);

    video.loop = false;
    video.style.filter = "";
    video.style.scale = "";

    bar.remove();
    bar = null;
    rails.forEach((rail) => rail.remove());
    rails = [];
    elements = null;
    videoHandlers = null;
    controlHandlers = null;
    captionShadow = null;
    activeVideo = null;
    loopMode = "none";
    markerA = null;
    markerB = null;
    isDraggingScrub = false;
    isOverControls = false;
  }

  // A language chosen while the bar is open relabels it at once.
  if (FD.i18n) FD.i18n.onChange(() => elements && applyLabels());

  FD.attachControls = attachControls;
  FD.detachControls = detachControls;
})();
