// Runs MediaPipe's face detection for faceTracker.js, in a hidden frame of the
// extension's own. Websites' security rules can't block it there, it doesn't hold up
// the page, and the manifest's connect-src keeps it from reaching any server.
import { FaceDetector } from "./vendor/mediapipe/vision.js";
import createWasm from "./vendor/mediapipe/wasm.js";

const MIN_CONFIDENCE = 0.4;

async function start(port) {
  self.ModuleFactory = createWasm;
  const detector = await FaceDetector.createFromOptions(
    { wasmBinaryPath: "vendor/mediapipe/wasm.wasm" },
    {
      baseOptions: { modelAssetPath: "vendor/mediapipe/face.tflite", delegate: "CPU" },
      runningMode: "IMAGE",
      minDetectionConfidence: MIN_CONFIDENCE,
    }
  );
  port.onmessage = ({ data: image }) => {
    const { detections } = detector.detect(image);
    port.postMessage(detections.map(({ boundingBox }) => boundingBox));
  };
  port.postMessage("ready");
}

window.addEventListener(
  "message",
  ({ ports: [port] }) => start(port).catch((err) => port.postMessage({ error: String(err) })),
  { once: true }
);
