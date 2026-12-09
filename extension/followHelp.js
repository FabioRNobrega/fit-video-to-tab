// The dialogs that explain Follow Area and Captions when they are first turned on. Colors, type and
// layout are PereneDialog's, from Perene.SDK (Perene.UI Themes/Controls).
(function () {
  const FD = (window.__fdExt = window.__fdExt || {});

  const FONTS = [
    ["Fit Video Body", "400", "Montserrat-Regular"],
    ["Fit Video Body", "600", "Montserrat-SemiBold"],
    ["Fit Video Title", "600", "ZillaSlab-SemiBold"],
  ];

  const STYLE = `
    dialog {
      all: initial;
      --surface: light-dark(#f8efd9, #141f19);
      --elevated: light-dark(#e6d6ae, #1b2a22);
      --border: light-dark(#d2be8d, #28352d);
      --border-strong: light-dark(#b9a578, #3a4a40);
      --text-strong: light-dark(#2b2418, #edeae0);
      --text: light-dark(#4a4030, #c9d2cb);
      --text-muted: light-dark(#6b6048, #8fa398);
      --focus: light-dark(#755618, #e0ba76);
      display: block;
      position: fixed;
      inset: 0;
      box-sizing: border-box;
      width: min(500px, calc(100vw - 32px));
      height: fit-content;
      max-height: calc(100vh - 32px);
      margin: auto;
      overflow: auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: 0 1px 3px #0006;
      color: var(--text);
      font: 16px/1.5 "Fit Video Body", sans-serif;
      pointer-events: auto;
      animation: open 0.15s ease-out;
    }
    dialog::backdrop {
      background: light-dark(#16211b73, #00000099);
    }
    @keyframes open {
      from { opacity: 0; transform: scale(0.96); }
    }
    @media (prefers-reduced-motion: reduce) {
      dialog { animation: none; }
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 8px 0 16px;
    }
    h2 {
      margin: 0;
      color: var(--text-strong);
      font: 600 18px/24px "Fit Video Title", serif;
    }
    main {
      padding: 16px;
    }
    ol {
      margin: 0 0 12px;
      padding-left: 22px;
    }
    li {
      margin-bottom: 6px;
    }
    p {
      margin: 0 0 12px;
      color: var(--text-muted);
      font-size: 13px;
    }
    label {
      display: flex;
      align-items: center;
      gap: 10px;
      width: fit-content;
      min-height: 32px;
      font-size: 14px;
      cursor: pointer;
    }
    input {
      appearance: none;
      width: 20px;
      height: 20px;
      margin: 0;
      background: var(--elevated);
      border: 1.5px solid var(--border-strong);
      border-radius: 4px;
      cursor: pointer;
    }
    input:checked {
      background: #b98a2e;
      border-color: #b98a2e;
    }
    input:checked::before {
      content: "";
      display: block;
      width: 5px;
      height: 10px;
      margin: 1px auto;
      border: solid #16211b;
      border-width: 0 2px 2px 0;
      transform: rotate(45deg);
    }
    footer {
      display: flex;
      justify-content: flex-end;
      padding: 12px 16px;
      border-top: 1px solid var(--border);
    }
    button {
      min-height: 38px;
      padding: 6px 12px;
      background: #b98a2e;
      border: 1px solid #b98a2e;
      border-radius: 6px;
      color: #16211b;
      font: 600 16px "Fit Video Body", sans-serif;
      cursor: pointer;
    }
    button:hover {
      background: #9d7527;
      border-color: #946e25;
    }
    header button {
      width: 40px;
      height: 40px;
      padding: 0;
      background: none;
      border: none;
      color: var(--text-muted);
    }
    header button:hover {
      background: none;
      color: var(--text-strong);
    }
    a {
      color: var(--focus);
    }
    :focus-visible {
      outline: 3px solid var(--focus);
      outline-offset: 2px;
    }
  `;

  let fontsAdded = false;

  // From bytes, as a website's security rules may block font addresses. Without
  // them the dialog uses the system's fonts.
  function addFonts() {
    if (fontsAdded) return;
    fontsAdded = true;
    FONTS.forEach(async ([family, weight, file]) => {
      try {
        const response = await fetch(chrome.runtime.getURL(`fonts/${file}.woff2`));
        const font = new FontFace(family, await response.arrayBuffer(), { weight });
        document.fonts.add(await font.load());
      } catch (err) {
        // Keep the fallback.
      }
    });
  }

  // Resolves to whether the viewer wants to go on. It belongs to `parent`, and
  // goes away with it.
  // `help` gives the role, title, steps, note and the setting that hides it.
  function showHelp(parent, help) {
    if (FD.settings.current[help.hideSetting]) return Promise.resolve(true);
    addFonts();
    const host = document.createElement("div");
    host.setAttribute("data-fd-role", help.role);
    parent.appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>${STYLE}</style>
      <dialog aria-labelledby="title">
        <header>
          <h2 id="title">${help.title}</h2>
          <button type="button" value="close" aria-label="Close">✕</button>
        </header>
        <main>
          <ol>${help.steps.map((step) => `<li>${step}</li>`).join("")}</ol>
          <p>${help.note}</p>
          <label><input type="checkbox" />Don't show me again</label>
        </main>
        <footer><button type="button" value="start" autofocus>Got it</button></footer>
      </dialog>`;
    const dialog = root.querySelector("dialog");
    const { theme } = FD.settings.current;
    dialog.style.colorScheme = theme === "system" ? "light dark" : theme;

    // Keeps Escape from also leaving fill mode, and Space from pausing the video.
    for (const type of ["keydown", "keypress", "keyup"]) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }
    return new Promise((resolve) => {
      dialog.addEventListener("click", (event) => {
        if (event.target.value === "start" || event.target.value === "close") {
          dialog.close(event.target.value);
        } else if (event.target === dialog) {
          const box = dialog.getBoundingClientRect();
          const inside =
            event.clientX >= box.left &&
            event.clientX <= box.right &&
            event.clientY >= box.top &&
            event.clientY <= box.bottom;
          if (!inside) dialog.close("close");
        }
      });
      dialog.addEventListener("close", () => {
        const start = dialog.returnValue === "start";
        if (start && root.querySelector("input").checked) {
          FD.settings.save({ [help.hideSetting]: true });
        }
        host.remove();
        resolve(start);
      });
      dialog.showModal();
    });
  }

  FD.showFollowHelp = (parent) =>
    showHelp(parent, {
      role: "follow-help",
      title: "Follow a person",
      steps: [
        "Draw a box around a person, with their face inside it.",
        "The view moves left and right to keep them in the middle.",
        "To follow someone else, draw a new box. To stop, click the button again.",
      ],
      note: "Faces are found on your device. Nothing is saved or sent.",
      hideSetting: "hideFollowHelp",
    });

  FD.showCaptionHelp = (parent) =>
    showHelp(parent, {
      role: "caption-help",
      title: "Captions",
      steps: [
        "Captions follow the language that is spoken, so it has to be chosen first.",
        "Pick it in the menu beside the CC button (EN, JA, ES or PT) while captions are on.",
        "The language you pick is used next time too. You can also set it in the extension's menu, on the Captions tab.",
      ],
      note:
        "Speech is recognized on your device by Vosk's small models, which know a fixed list of words for each language. " +
        "Names and words from other languages (for example English words in Portuguese speech) can come out as a similar word. " +
        'Nothing is saved or sent. <a href="https://alphacephei.com/vosk/" target="_blank" rel="noopener noreferrer">About the models</a>',
      hideSetting: "hideCaptionHelp",
    });
})();
