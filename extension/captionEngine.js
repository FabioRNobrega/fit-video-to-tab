// Opens and closes captionWorker.html, the hidden frame that runs Vosk speech
// recognition, the way faceTracker.js opens faceDetector.html. Closing the frame
// releases the model's memory. Used by captions.js. See
// Specs/20261208113748-local-whisper-captions/.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const LOAD_TIMEOUT_MS = 60000;

  let frame = null;
  let port = null;

  // Loads the model for `language` (one of FD.settings.captionLanguages). onText(text,
  // final) gets each guess at the words being said (final: false) and then the
  // finished sentence (final: true). Resolves once the model is ready.
  function loadCaptionEngine(parent, language, onText) {
    closeCaptionEngine();
    return new Promise((resolve, reject) => {
      const created = document.createElement("iframe");
      const fail = (err) => {
        if (frame === created) closeCaptionEngine();
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error("timeout")), LOAD_TIMEOUT_MS);
      const url = new URL(chrome.runtime.getURL("captionWorker.html"), location.href);
      created.hidden = true;
      created.setAttribute("data-fd-role", "caption-worker");
      created.src = url.href;
      created.addEventListener("load", () => {
        const channel = new MessageChannel();
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timer);
          if (frame !== created) return;
          if (!data || !data.ready) return fail(new Error((data && data.error) || "failed"));
          port = channel.port1;
          port.onmessage = ({ data: reply }) => {
            if (reply.partial) onText(reply.partial, false);
            else if (reply.final) onText(reply.final, true);
          };
          resolve();
        };
        created.contentWindow.postMessage({ language, model: FD.settings.captionModel(language) }, url.origin, [channel.port2]);
      });
      frame = created;
      parent.appendChild(created);
    });
  }

  // samples: 16 kHz mono Float32Array, transferred.
  function feedCaptions(samples) {
    if (port) port.postMessage({ samples }, [samples.buffer]);
  }

  function resetCaptions() {
    if (port) port.postMessage({ reset: true });
  }

  function closeCaptionEngine() {
    if (frame) frame.remove();
    if (port) port.close();
    frame = port = null;
  }

  FD.loadCaptionEngine = loadCaptionEngine;
  FD.feedCaptions = feedCaptions;
  FD.resetCaptions = resetCaptions;
  FD.closeCaptionEngine = closeCaptionEngine;
})();
