// Follows a person by their face, found in each frame by MediaPipe, which runs
// in faceDetector.html. Used by followArea.js. See Specs/20261203154157-follow-area/.
//
// The viewer's box keeps its place and size relative to the face. So it may be
// drawn around the whole person, and it grows when they come closer.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const VIEW_SIZE = 256; // pixels; the model itself uses 192
  const VIEW_FACES = 4; // a face is judged in a view this many times its size
  const LOAD_TIMEOUT_MS = 15000;
  const MISSES = 8; // frames in a row without the face, as when it turns away
  const SAME_PERSON = 0.55; // how alike the colors must be, up to 1
  const SAME_PERSON_FOUND = 0.7; // after losing them
  const COLORS = 6; // steps per channel

  let frame = null; // faceDetector.html
  let port = null;
  let waiting = []; // the detector answers in order

  // Resolves once the detector is ready. Closing it leaves requests unanswered.
  function loadFaceDetector(parent) {
    if (port) return Promise.resolve();
    closeFaceDetector();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS);
      const url = new URL(chrome.runtime.getURL("faceDetector.html"), location.href);
      const created = document.createElement("iframe");
      created.hidden = true;
      created.src = url.href;
      created.addEventListener("load", () => {
        const channel = new MessageChannel();
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timer);
          if (data !== "ready") return reject(new Error(data.error));
          port = channel.port1;
          port.onmessage = ({ data: boxes }) => waiting.shift()(boxes);
          resolve();
        };
        created.contentWindow.postMessage("start", url.origin, [channel.port2]);
      });
      frame = created;
      parent.appendChild(created);
    });
  }

  function closeFaceDetector() {
    if (frame) frame.remove();
    if (port) port.close();
    frame = port = null;
    waiting = [];
  }

  function findFaces(image) {
    return new Promise((resolve) => {
      waiting.push(resolve);
      port.postMessage(image);
    });
  }

  function createFaceTracker(video) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = VIEW_SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true });

    let face = null; // { x, y, size }: center and width, in video pixels
    let drawnBox = null; // what the viewer drew, relative to the face
    let colors = null;
    let lost = false;
    let misses = 0;
    let searchCount = 0;

    // Finds the faces in a square part of the video.
    async function detect(x, y, size) {
      const left = x - size / 2;
      const top = y - size / 2;
      const scale = VIEW_SIZE / size;
      context.fillRect(0, 0, VIEW_SIZE, VIEW_SIZE);
      context.drawImage(
        video,
        -left * scale,
        -top * scale,
        video.videoWidth * scale,
        video.videoHeight * scale
      );
      // Throws a SecurityError when the page may not read the video.
      const image = context.getImageData(0, 0, VIEW_SIZE, VIEW_SIZE);
      const faces = (await findFaces(image)).map((box) => ({
        x: left + (box.originX + box.width / 2) / scale,
        y: top + (box.originY + box.height / 2) / scale,
        size: box.width / scale,
      }));
      return { faces, data: image.data };
    }

    // How common each color is in the middle of a view: face, hair and clothes.
    function countColors(data) {
      const counts = new Float32Array(COLORS ** 3);
      const from = VIEW_SIZE / 4;
      const to = VIEW_SIZE - from;
      const step = COLORS / 256;
      for (let y = from; y < to; y += 2) {
        for (let x = from; x < to; x += 2) {
          const p = (y * VIEW_SIZE + x) * 4;
          const r = Math.floor(data[p] * step);
          const g = Math.floor(data[p + 1] * step);
          const b = Math.floor(data[p + 2] * step);
          counts[(r * COLORS + g) * COLORS + b]++;
        }
      }
      const total = (VIEW_SIZE / 4) ** 2;
      return counts.map((count) => count / total);
    }

    function likeness(other) {
      return colors.reduce((sum, value, i) => sum + Math.sqrt(value * other[i]), 0);
    }

    // Looks at a face up close, so its size is measured the same way every time.
    async function lookAt(guess) {
      const { faces, data } = await detect(guess.x, guess.y, guess.size * VIEW_FACES);
      const distance = (f) => Math.hypot(f.x - guess.x, f.y - guess.y) / guess.size;
      const near = faces
        .filter((f) => distance(f) < 1 && f.size < guess.size * 2 && f.size > guess.size / 2)
        .sort((a, b) => distance(a) - distance(b))[0];
      return near && { ...near, colors: countColors(data) };
    }

    // The likeliest of some faces to be the person, if any of them is.
    async function recognize(faces) {
      const seen = await Promise.all(faces.slice(0, 4).map(lookAt));
      return seen
        .filter((f) => f && likeness(f.colors) > SAME_PERSON_FOUND)
        .sort((a, b) => likeness(b.colors) - likeness(a.colors))[0];
    }

    async function follow() {
      let seen = await lookAt(face);
      if (!seen || likeness(seen.colors) < SAME_PERSON) {
        // They may have moved quickly.
        seen = await recognize((await detect(face.x, face.y, face.size * VIEW_FACES * 2)).faces);
      }
      if (!seen) {
        if (++misses >= MISSES) lost = true;
        return;
      }
      misses = 0;
      face = {
        x: seen.x,
        y: seen.y,
        size: face.size + (seen.size - face.size) * 0.4, // the measured size jitters
      };
      colors = colors.map((value, i) => value * 0.95 + seen.colors[i] * 0.05);
    }

    // One view per frame: the whole picture, then closer ones for small faces.
    async function search() {
      const { videoWidth: width, videoHeight: height } = video;
      const side = Math.min(width, height);
      const closer = Math.ceil(Math.max(width, height) / side) * 2 - 1;
      const i = searchCount++ % (closer + 1);
      const along = closer > 1 ? (i - 1) / (closer - 1) : 0.5;
      const { faces } = await (i === 0
        ? detect(width / 2, height / 2, Math.max(width, height))
        : detect(
            width > height ? side / 2 + (width - side) * along : width / 2,
            width > height ? height / 2 : side / 2 + (height - side) * along,
            side
          ));
      const found = await recognize(faces);
      if (!found) return;
      face = found;
      lost = false;
      misses = 0;
    }

    return {
      // Returns whether there is a face in the box.
      async select(x, y, width, height) {
        const drawn = {
          x: x * video.videoWidth,
          y: y * video.videoHeight,
          width: width * video.videoWidth,
          height: height * video.videoHeight,
        };
        const inside = (f) =>
          Math.abs(f.x - drawn.x) < drawn.width / 2 && Math.abs(f.y - drawn.y) < drawn.height / 2;
        const longest = Math.max(drawn.width, drawn.height);
        for (const reach of [1.2, 2.5]) {
          const { faces } = await detect(drawn.x, drawn.y, longest * reach);
          const largest = faces
            .filter(inside)
            .sort((a, b) => b.size - a.size)[0];
          const seen = largest && (await lookAt(largest));
          if (!seen) continue;
          face = seen;
          colors = seen.colors;
          drawnBox = {
            x: (drawn.x - face.x) / face.size,
            y: (drawn.y - face.y) / face.size,
            width: drawn.width / face.size,
            height: drawn.height / face.size,
          };
          return true;
        }
        return false;
      },

      async update() {
        if (lost) await search();
        else await follow();
      },

      get area() {
        return {
          x: (face.x + drawnBox.x * face.size) / video.videoWidth,
          y: (face.y + drawnBox.y * face.size) / video.videoHeight,
          width: (drawnBox.width * face.size) / video.videoWidth,
          height: (drawnBox.height * face.size) / video.videoHeight,
          lost,
        };
      },
    };
  }

  FD.loadFaceDetector = loadFaceDetector;
  FD.closeFaceDetector = closeFaceDetector;
  FD.createFaceTracker = createFaceTracker;
})();
