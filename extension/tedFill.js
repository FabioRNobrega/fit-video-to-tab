// TED talk pages (ted.com): keeps the Fill button visible on the talk player
// without waiting for hover. While TED's pre-roll ad plays, Google's ad player
// covers the video with a cross-origin frame that swallows every pointer
// event, so content.js's hover reveal never sees the pointer there.
(function () {
  if (window.top !== window || !/(^|\.)ted\.com$/.test(location.hostname)) return;

  const FD = (window.__fdExt = window.__fdExt || {});
  const PLAYER = "media-controller#video-player-container";

  // The talk's own <video>, not the hidden ad <video>s inside the same player.
  function isTalkVideo(video) {
    if (video.parentElement?.matches(PLAYER) !== true) return false;
    const rect = video.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  FD.tedFill = { alwaysVisible: isTalkVideo };
})();
