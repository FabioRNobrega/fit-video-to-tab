// Runs inside captionWorker.html, a hidden extension page that captionEngine.js
// opens: as the page's own security rules don't apply here, WebAssembly is
// allowed, and the manifest's connect-src 'self' keeps it offline. Vosk (Kaldi)
// recognizes speech as it streams in, so words come one by one, a fraction of a
// second after they are said. The model for the chosen language is bundled and
// kept in memory only. See Specs/20261208113748-local-whisper-captions/.
(function () {
  const RATE = 16000;
  const MODELS = {
    en: "vosk-model-small-en-us-0.15",
    ja: "vosk-model-small-ja-0.22",
    es: "vosk-model-small-es-0.42",
    pt: "vosk-model-small-pt-0.3",
  };

  window.addEventListener(
    "message",
    async ({ data, ports: [port] }) => {
      if (!port || !data || !MODELS[data.language]) return;
      let model;
      try {
        const url = new URL(`vendor/vosk/models/${MODELS[data.language]}.tar.gz`, location.href);
        model = await Vosk.createModel(url.href, -1); // -1: no Kaldi logging
      } catch (err) {
        port.postMessage({ error: String((err && err.message) || "no model") });
        return;
      }
      let recognizer = null;
      const listen = () => {
        recognizer = new model.KaldiRecognizer(RATE);
        recognizer.on("partialresult", ({ result }) => {
          if (result.partial) port.postMessage({ partial: result.partial });
        });
        recognizer.on("result", ({ result }) => {
          if (result.text) port.postMessage({ final: result.text });
        });
      };
      listen();
      port.onmessage = ({ data: message }) => {
        if (message.samples) {
          recognizer.acceptWaveformFloat(message.samples, RATE);
        } else if (message.reset) {
          // After a seek: forget the words in progress.
          recognizer.remove();
          listen();
        }
      };
      port.postMessage({ ready: true });
    },
    { once: true }
  );
})();
