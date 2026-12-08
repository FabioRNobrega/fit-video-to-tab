// Runs in Netflix's MAIN world. Setting <video>.currentTime directly makes
// Netflix's player abort with error M7375, so seeks go through its own API.
(function () {
  if (window.top !== window) return;

  function player() {
    const api = window.netflix?.appContext?.state?.playerApp?.getAPI?.()?.videoPlayer;
    const ids = api?.getAllPlayerSessionIds?.() || [];
    const id = ids.find((s) => s.startsWith("watch")) || ids[0];
    return id ? api.getVideoPlayerBySessionId(id) : null;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.type !== "fd-netflix-seek") return;
    const ms = Math.max(0, Math.round(Number(event.data.seconds) * 1000));
    if (!Number.isFinite(ms)) return;
    try {
      player()?.seek(ms);
    } catch (error) {
      console.warn("[Fit Video] Netflix seek failed", error);
    }
  });
})();
