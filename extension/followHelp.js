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
    input[type="radio"] {
      border-radius: 50%;
    }
    input[type="radio"]:checked::before {
      width: 8px;
      height: 8px;
      margin: 4.5px auto;
      border: none;
      border-radius: 50%;
      background: #16211b;
      transform: none;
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

  // Opens a dialog that belongs to `parent` and goes away with it. `body` and
  // `footer` are its HTML. Resolves to the dialog's root and returnValue
  // ("close" when dismissed) once `onClose(root, value)` has run.
  function openDialog(parent, role, title, body, footer, onClose) {
    addFonts();
    const host = document.createElement("div");
    host.setAttribute("data-fd-role", role);
    parent.appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>${STYLE}</style>
      <dialog aria-labelledby="title" lang="${FD.i18n.language()}">
        <header>
          <h2 id="title">${title}</h2>
          <button type="button" value="close" aria-label="${FD.t("help.close")}">✕</button>
        </header>
        <main>${body}</main>
        <footer>${footer}</footer>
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
        if (event.target.tagName === "BUTTON" && event.target.value) {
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
        const value = dialog.returnValue || "close";
        onClose(root, value);
        host.remove();
        resolve(value);
      });
      dialog.showModal();
    });
  }

  // Resolves to whether the viewer wants to go on.
  // `help` gives the role, title, steps, note and the setting that hides it.
  function showHelp(parent, help) {
    if (FD.settings.current[help.hideSetting]) return Promise.resolve(true);
    const body = `
      <ol>${help.steps.map((step) => `<li>${step}</li>`).join("")}</ol>
      <p>${help.note}</p>
      <label><input type="checkbox" />${FD.t("help.dontShow")}</label>`;
    const footer = `<button type="button" value="start" autofocus>${FD.t("help.gotIt")}</button>`;
    return openDialog(parent, help.role, help.title, body, footer, (root, value) => {
      if (value === "start" && root.querySelector("input").checked) {
        FD.settings.save({ [help.hideSetting]: true });
      }
    }).then((value) => value === "start");
  }

  FD.showFollowHelp = (parent) =>
    showHelp(parent, {
      role: "follow-help",
      title: FD.t("help.follow.title"),
      steps: [FD.t("help.follow.step1"), FD.t("help.follow.step2"), FD.t("help.follow.step3")],
      note: FD.t("help.follow.note"),
      hideSetting: "hideFollowHelp",
    });

  FD.showCaptionHelp = (parent) =>
    showHelp(parent, {
      role: "caption-help",
      title: FD.t("help.captions.title"),
      steps: [FD.t("help.captions.step1"), FD.t("help.captions.step2", {
        languages: new Intl.ListFormat(FD.i18n.language(), { type: "disjunction" }).format(
          FD.settings.captionLanguages.map((code) => code.toUpperCase())
        ),
      }), FD.t("help.captions.step3")],
      note:
        FD.t("help.captions.note") +
        ` <a href="https://alphacephei.com/vosk/" target="_blank" rel="noopener noreferrer">${FD.t("help.captions.link")}</a>`,
      hideSetting: "hideCaptionHelp",
    });

  // Asks for the interface language the first time a video is filled. Each
  // language is written in itself; the browser's is preselected. Closing
  // without choosing keeps English. Resolves to the saved code.
  let picking = null;
  FD.showLanguagePicker = (parent) => {
    if (picking) return picking;
    const preselected = FD.i18n.browserLanguage();
    const body = `
      <p>${FD.t("picker.intro")}</p>
      <div role="radiogroup" aria-labelledby="title">${FD.i18n.languages
        .map(
          ({ code, name }) =>
            `<label lang="${code}"><input type="radio" name="language" value="${code}"${
              code === preselected ? " checked" : ""
            } />${name}</label>`
        )
        .join("")}</div>`;
    const footer = `<button type="button" value="choose" autofocus>${FD.t("picker.continue")}</button>`;
    let chosen = "en";
    picking = openDialog(parent, "language-picker", FD.t("picker.title"), body, footer, (root, value) => {
      if (value === "choose") chosen = root.querySelector('input[name="language"]:checked').value;
      FD.settings.save({ uiLanguage: chosen });
    }).then(() => {
      picking = null;
      return chosen;
    });
    return picking;
  };
})();
