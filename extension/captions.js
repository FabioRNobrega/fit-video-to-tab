// Captions for the filled video: takes its audio with captureStream(), turns it
// into 16 kHz mono and streams it to Vosk (captionEngine.js), which sends back
// words as they are recognized. They roll up word by word, like YouTube's.
// Nothing is stored, and stopping closes the model's frame. fillControls.js calls
// FD.toggleCaptions / FD.stopCaptions / FD.setCaptionLanguage. See
// Specs/20261208113748-local-whisper-captions/.
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const RATE = 16000; // what Whisper expects
  const LINE_CHARS = 32; // a caption line starts over past this, like YouTube's
  const PACE_MS = 180; // one word is added this often, so words don't come in bursts
  const CATCH_UP_MS = 60; // the pace while more than CATCH_UP words wait
  const CATCH_UP = 4;
  const ROLL_MS = 200; // a full line slides up this long
  const LINES = 2;
  const UNSETTLED = 2; // the last words of a guess, which may still change
  const SILENT_SECONDS = 10; // only zeros this long: the audio can't be read
  const NO_AUDIO_MS = 4000; // playing this long without an audio track
  const SHOW_SECONDS = 4; // a caption with nothing newer disappears after this
  const MESSAGE_MS = 4000;

  const MESSAGES = {
    loading: "Loading captions…",
    unavailable: "Captions unavailable",
    blocked: "Can't caption this video",
  };

  let styleInjected = false;
  let session = null;

  function injectStyle(shadow) {
    if (styleInjected) return;
    styleInjected = true;
    const style = document.createElement("style");
    style.textContent = `
      .fd-captions {
        position: fixed;
        left: 10%;
        right: 10%;
        bottom: 110px;
        z-index: 2147483646;
        display: flex;
        justify-content: center;
        pointer-events: none;
      }
      .fd-captions[hidden] { display: none; }
      .fd-caption-text {
        box-sizing: content-box;
        max-width: 100%;
        color: var(--fd-caption-color);
        font: 600 var(--fd-caption-size) / 1.25 system-ui, sans-serif;
        text-align: center;
        overflow-wrap: anywhere;
        white-space: pre-line;
        -webkit-text-stroke: 0.14em var(--fd-caption-outline);
        paint-order: stroke fill;
      }
      /* Captions: a fixed-width block, so lines start at the same left edge and
         new words appear in place; two lines show, the older sliding up. */
      .fd-captions:not(.is-message) .fd-caption-text {
        width: min(100%, ${LINE_CHARS + 2}ch);
        max-height: 2.5em;
        padding: 0.15em 0;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        overflow: hidden;
      }
      .fd-caption-line {
        display: block;
        width: fit-content;
        padding: 0 0.3em;
        white-space: nowrap;
        background: var(--fd-caption-box);
      }
      /* The line that moved away shows only while it slides out. */
      .fd-caption-roll:not(.is-rolling) > .fd-caption-line:nth-last-child(3) {
        visibility: hidden;
      }
      .fd-captions.is-message .fd-caption-text {
        font-size: calc(var(--fd-caption-size) * 0.7);
      }
    `;
    shadow.appendChild(style);
  }

  // ---- Text handling -------------------------------------------------------

  const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

  // Splits text into words (Japanese included, which has no spaces). Each
  // word keeps the spaces and punctuation after it; key is what is compared.
  function tokenize(text) {
    const words = [];
    for (const { segment, isWordLike } of segmenter.segment(text)) {
      if (isWordLike) {
        words.push({ text: segment, key: segment.toLowerCase() });
      } else if (words.length) {
        words[words.length - 1].text += segment;
      }
    }
    return words;
  }

  // Wide (CJK) characters count twice, as they take about two narrow ones' room.
  function textLength(text) {
    let length = 0;
    for (const char of text) length += char.codePointAt(0) >= 0x2e80 ? 2 : 1;
    return length;
  }

  // Breaks words into lines of up to LINE_CHARS.
  function toLines(words) {
    const lines = [];
    let line = [];
    let length = 0;
    for (const word of words) {
      if (line.length && length + textLength(word.text) > LINE_CHARS) {
        lines.push(line);
        line = [];
        length = 0;
      }
      line.push(word);
      length += textLength(word.text);
    }
    if (line.length) lines.push(line);
    return lines;
  }

  // ---- Audio ---------------------------------------------------------------

  // Averages groups of samples down to 16 kHz.
  function downsample(input, fromRate) {
    if (fromRate === RATE) return Float32Array.from(input);
    const ratio = fromRate / RATE;
    const output = new Float32Array(Math.floor(input.length / ratio));
    for (let i = 0; i < output.length; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      output[i] = sum / Math.max(1, end - start);
    }
    return output;
  }

  function captureStream(video) {
    const capture = video.captureStream || video.mozCaptureStream;
    return capture.call(video);
  }

  // ---- Session -------------------------------------------------------------

  function showMessage(key) {
    if (!session) return;
    session.layer.classList.add("is-message");
    session.text.textContent = MESSAGES[key];
    session.layer.hidden = false;
    session.cue = null;
    session.lines = [];
    session.used = 0;
  }

  function clearShown() {
    if (!session) return;
    session.layer.classList.remove("is-message");
    session.layer.hidden = true;
    session.text.textContent = "";
    session.cue = null;
    session.lines = [];
  }

  function clearQueue() {
    clearTimeout(session.pacer);
    session.pacer = 0;
    session.queue = [];
  }

  // Shows a message for a moment, in a layer of its own.
  function showNote(shadow, key) {
    const note = buildLayer(shadow);
    note.layer.classList.add("is-message");
    note.text.textContent = MESSAGES[key];
    note.layer.hidden = false;
    setTimeout(() => note.release(), MESSAGE_MS);
  }

  // Ends the session, says why, and tells the bar captions are off.
  function failWith(key) {
    if (!session) return;
    const { shadow, onState } = session;
    stop();
    showNote(shadow, key);
    onState(false);
  }

  function buildLayer(shadow) {
    injectStyle(shadow);
    const layer = document.createElement("div");
    layer.className = "fd-captions";
    layer.hidden = true;
    const text = document.createElement("div");
    text.className = "fd-caption-text";
    text.setAttribute("data-fd-role", "caption-text");
    text.setAttribute("aria-live", "polite");
    layer.appendChild(text);
    shadow.appendChild(layer);
    const unsubscribe = FD.settings.applyCaptionStyle(layer);
    return {
      layer,
      text,
      release() {
        unsubscribe();
        layer.remove();
      },
    };
  }

  // Forgets the words in progress and the shown text, as after a seek.
  function reset() {
    if (!session || !session.ready) return;
    FD.resetCaptions();
    session.used = 0;
    clearQueue();
    clearShown();
  }

  // An audio track that only ever gives zeros: cross-origin media or DRM.
  function checkSilence(samples) {
    if (session.heardSound) return true;
    if (samples.some((s) => s !== 0)) {
      session.heardSound = true;
      return true;
    }
    session.silentSamples += samples.length;
    if (session.silentSamples < SILENT_SECONDS * RATE) return true;
    console.info("Captions: the video's audio reads as silence");
    failWith("blocked");
    return false;
  }

  function onAudio(event) {
    const { video } = session;
    if (video.paused || video.seeking) return;
    const samples = downsample(event.inputBuffer.getChannelData(0), event.inputBuffer.sampleRate);
    if (!checkSilence(samples)) return;
    if (session.ready) FD.feedCaptions(samples);
  }

  // Rolls captions up like YouTube's: words are added at the end of the line,
  // one every PACE_MS, and are never rewritten; a full line slides up; when the
  // speaker pauses (Vosk ends the sentence), the next words start a new line.
  // Vosk's guesses keep changing at their end ("house" becoming "horse"), so
  // the last UNSETTLED words of a guess wait until they settle or the sentence
  // ends. Only the last LINES lines show; with nothing new for SHOW_SECONDS, the
  // caption clears.
  function onText(text, final) {
    if (!session || !session.ready) return;
    const words = tokenize(text + " ");
    const settled = final ? words : words.slice(0, Math.max(0, words.length - UNSETTLED));
    session.queue.push(...settled.slice(session.used));
    session.used = final ? 0 : settled.length;
    if (final) session.queue.push(PAUSE);
    if (!session.pacer) pace();
  }

  const PAUSE = { pause: true };

  // Adds the next waiting word; faster while many wait, so captions don't fall
  // behind the speech.
  function pace() {
    session.pacer = 0;
    const item = session.queue.shift();
    if (!item) return;
    if (item === PAUSE) {
      const line = session.lines[session.lines.length - 1];
      if (line) line.closed = true;
    } else {
      addWord(item);
    }
    if (session.queue.length) {
      const delay = session.queue.length > CATCH_UP ? CATCH_UP_MS : PACE_MS;
      session.pacer = setTimeout(pace, item === PAUSE ? 0 : delay);
    }
  }

  // Whether `word` starts a new line (after a pause, or when the line is full).
  function startsLine(word) {
    const line = session.lines[session.lines.length - 1];
    if (!line || line.closed) return true;
    return textLength(line.map((w) => w.text).join("")) + textLength(word.text) > LINE_CHARS;
  }

  function addWord(word) {
    const line = session.lines[session.lines.length - 1];
    const newLine = startsLine(word);
    if (newLine) session.lines.push([word]);
    else line.push(word);
    // One line more than shows, for the slide.
    session.lines = session.lines.slice(-(LINES + 1));
    session.cue = { until: session.video.currentTime + SHOW_SECONDS * session.video.playbackRate };
    session.layer.classList.remove("is-message");
    session.layer.hidden = false;
    if (session.roll.parentNode !== session.text) session.text.replaceChildren(session.roll);
    session.roll.replaceChildren(
      ...session.lines.map((words) => {
        const element = document.createElement("span");
        element.className = "fd-caption-line";
        element.textContent = words.map((w) => w.text).join("").trim();
        return element;
      })
    );
    if (newLine && session.lines.length > 1) roll();
  }

  // Slides the lines up by one: they start where they were, a line lower.
  function roll() {
    const { roll: element } = session;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.style.transition = "none";
    element.style.transform = "translateY(1.25em)";
    element.classList.add("is-rolling");
    element.getBoundingClientRect();
    element.style.transition = `transform ${ROLL_MS}ms ease-out`;
    element.style.transform = "";
    clearTimeout(session.rollTimer);
    session.rollTimer = setTimeout(() => element.classList.remove("is-rolling"), ROLL_MS);
  }


  function render() {
    if (!session || !session.ready || !session.cue) return;
    if (session.video.currentTime > session.cue.until) clearShown();
  }

  function tick() {
    if (!session) return;
    render();
    session.frame = requestAnimationFrame(tick);
  }

  function watchForAudioTrack(stream) {
    const check = () => {
      if (!session || stream.getAudioTracks().length) return;
      if (session.video.paused) {
        session.noAudioTimer = setTimeout(check, NO_AUDIO_MS);
        return;
      }
      failWith("blocked");
    };
    session.noAudioTimer = setTimeout(check, NO_AUDIO_MS);
  }

  function connectAudio() {
    const { stream } = session;
    const tracks = stream.getAudioTracks();
    if (!tracks.length || session.source) return;
    console.info("Captions: reading the video's audio");
    const context = session.context;
    session.source = context.createMediaStreamSource(new MediaStream([tracks[0]]));
    // Mono input; its output stays silent, so the video isn't heard twice.
    session.processor = context.createScriptProcessor(4096, 1, 1);
    session.processor.onaudioprocess = onAudio;
    session.source.connect(session.processor);
    session.processor.connect(context.destination);
    context.resume();
  }

  function start(video, shadow, onState) {
    let stream;
    try {
      stream = captureStream(video);
    } catch (err) {
      // Cross-origin media without CORS, or DRM.
      showNote(shadow, "blocked");
      onState(false);
      return;
    }

    const { layer, text, release } = buildLayer(shadow);
    session = {
      video,
      shadow,
      onState,
      stream,
      layer,
      text,
      release,
      context: new AudioContext(),
      source: null,
      processor: null,
      ready: false,
      heardSound: false,
      silentSamples: 0,
      cue: null,
      lines: [],
      used: 0,
      queue: [],
      pacer: 0,
      roll: Object.assign(document.createElement("div"), { className: "fd-caption-roll" }),
      frame: 0,
      noAudioTimer: 0,
    };
    video.classList.add("fd-captions-on");
    onState(true);
    showMessage("loading");

    session.onTrack = () => connectAudio();
    stream.addEventListener("addtrack", session.onTrack);
    connectAudio();
    watchForAudioTrack(stream);

    session.onReset = reset;
    ["seeking", "pause", "ratechange", "emptied"].forEach((type) =>
      video.addEventListener(type, session.onReset)
    );

    load(FD.settings.current.captionLanguage);
  }

  // Loads the model for `language`; the audio that plays meanwhile isn't
  // captioned.
  function load(language) {
    const current = session;
    current.ready = false;
    current.language = language;
    FD.loadCaptionEngine(current.shadow, language, onText).then(
      () => {
        if (session !== current || current.language !== language) return;
        console.info("Captions: model ready for", language);
        current.ready = true;
        clearShown();
        tick();
      },
      (err) => {
        if (session !== current || current.language !== language) return;
        console.warn("Captions: model failed to load", err);
        failWith("unavailable");
      }
    );
  }

  // The player's language menu: switches the model while captions are on.
  function setCaptionLanguage(language) {
    if (!session || session.language === language) return;
    cancelAnimationFrame(session.frame);
    clearQueue();
    showMessage("loading");
    load(language);
  }

  function stop() {
    if (!session) return;
    const current = session;
    session = null;
    FD.closeCaptionEngine();
    cancelAnimationFrame(current.frame);
    clearTimeout(current.noAudioTimer);
    clearTimeout(current.pacer);
    clearTimeout(current.rollTimer);
    current.stream.removeEventListener("addtrack", current.onTrack);
    ["seeking", "pause", "ratechange", "emptied"].forEach((type) =>
      current.video.removeEventListener(type, current.onReset)
    );
    if (current.processor) {
      current.processor.onaudioprocess = null;
      current.processor.disconnect();
    }
    if (current.source) current.source.disconnect();
    current.context.close();
    // The captured tracks are copies; stopping them leaves the video playing.
    current.stream.getTracks().forEach((track) => track.stop());
    current.video.classList.remove("fd-captions-on");
    current.release();
  }

  // onState(on) keeps the bar's button in step, including when captions stop
  // on their own (no audio, model failed).
  function toggleCaptions(video, shadow, onState) {
    if (session && session.video === video) {
      stop();
      onState(false);
    } else {
      stop();
      start(video, shadow, onState);
    }
  }

  function stopCaptions(video) {
    if (session && session.video === video) stop();
  }

  FD.toggleCaptions = toggleCaptions;
  FD.stopCaptions = stopCaptions;
  FD.setCaptionLanguage = setCaptionLanguage;
})();
