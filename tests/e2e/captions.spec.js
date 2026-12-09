// @ts-check
const { test, expect } = require("@playwright/test");
const { serveRepoAtOrigin } = require("./helpers/serveRepoAtOrigin");
const { stubChrome } = require("./helpers/stubChrome");

// Captions (extension/captions.js, captionEngine.js), see
// Specs/20261208113748-local-whisper-captions/. The real Vosk models are too big
// for the suite, so captionWorker.html is served as a stub that streams back
// words describing what it received. Everything else runs for real:
// captureStream() on a playing video, 16 kHz audio, the help, the menu and lines.
// Served over http, like follow-area.spec.js, so the frame can be routed.
const FIXTURE = "http://localhost/tests/fixtures/captions.html";
const CHUNK_TIMEOUT = 10000;

// A 30 s, 440 Hz tone as a 16-bit mono WAV file.
function toneWav() {
  const rate = 16000;
  const count = rate * 30;
  const buffer = Buffer.alloc(44 + count * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + count * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), 44 + i * 2);
  }
  return buffer;
}

// mode "ok": streams words back like Vosk: a partial guess grows by one word
// every few audio messages, and the third word ends the sentence (a pause). Each word
// says what the stub received ("w1_en": word 1, the model's
// language, 16 kHz, a real tone). "fail": the model fails to load.
function workerStub(mode) {
  return `<!doctype html><script type="module">
    window.addEventListener("message", ({ data: { language }, ports: [port] }) => {
      if (${JSON.stringify(mode)} === "fail") return port.postMessage({ error: "no model" });
      let messages = 0;
      let word = 0;
      let sentence = [];
      port.onmessage = ({ data }) => {
        if (data.reset) { sentence = []; return; }
        messages++;
        if (messages % 3) return;
        const loud = data.samples.some((s) => Math.abs(s) > 0.1);
        // ScriptProcessor buffers of 4096 at 44.1/48 kHz are ~1365-1486 samples at 16 kHz.
        const rate = data.samples.length > 1300 && data.samples.length < 1500;
        sentence.push("w" + ++word + "_" + language + (rate ? "" : "_badrate") + (loud ? "" : "_quiet"));
        if (sentence.length === 3) {
          port.postMessage({ final: sentence.join(" ") });
          sentence = [];
        } else {
          port.postMessage({ partial: sentence.join(" ") });
        }
      };
      port.postMessage({ ready: true });
    }, { once: true });
  </script>`;
}

async function open(page, { settings = { hideCaptionHelp: true }, mode = "ok" } = {}) {
  await serveRepoAtOrigin(page, "http://localhost/**");
  await page.route("**/tests/fixtures/tone.wav", (route) =>
    route.fulfill({ status: 200, contentType: "audio/wav", body: toneWav() })
  );
  await page.route("**/extension/captionWorker.html", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: workerStub(mode) })
  );
  await stubChrome(page, { settings });
  await page.goto(FIXTURE);
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
  await page.locator("#v1").evaluate((video) => video.play());
}

async function turnOnCaptions(page) {
  await page.locator("#v1").dispatchEvent("mousemove"); // reveals the bar
  await page.locator('[data-fd-role="captions"]').click();
}

const captionText = (page) => page.locator('[data-fd-role="caption-text"]');
const workerFrame = (page) => page.locator('[data-fd-role="caption-worker"]');

test("the captions button shows only while filled and starts off", async ({ page }) => {
  await open(page);
  const button = page.locator('[data-fd-role="captions"]');
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(button).toBeAttached();
  expect(await button.isHidden()).toBe(false);

  await page.keyboard.press("Escape");
  await expect(button).toHaveCount(0);
});

test("rolls words up as they settle, never rewriting them, with a new line after a pause", async ({ page }) => {
  await open(page);
  await turnOnCaptions(page);
  await expect(page.locator('[data-fd-role="captions"]')).toHaveAttribute("aria-pressed", "true");
  await expect(workerFrame(page)).toHaveCount(1);
  // Records every text the caption shows.
  await page.evaluate(() => {
    window.__seen = [];
    const find = (root) => {
      for (const el of root.querySelectorAll("*")) {
        const found = el.shadowRoot && (el.shadowRoot.querySelector('[data-fd-role="caption-text"]') || find(el.shadowRoot));
        if (found) return found;
      }
      return null;
    };
    setInterval(() => {
      const el = find(document);
      const text = el ? [...el.querySelectorAll(".fd-caption-line")].map((line) => line.textContent).join("|") || el.textContent : "";
      if (el && window.__seen[window.__seen.length - 1] !== text) window.__seen.push(text);
    }, 20);
  });

  // A guess's last two words wait; the sentence ends after three words.
  const lines = captionText(page).locator(".fd-caption-line");
  await expect(captionText(page)).toContainText("w9_", { timeout: CHUNK_TIMEOUT });
  // Three lines are kept for the slide; the block's height shows only two.
  await expect(lines).toHaveCount(3);
  const box = await captionText(page).boundingBox();
  const lineHeight = (await lines.last().boundingBox()).height;
  expect(box.height).toBeLessThan(lineHeight * 2.6);
  const seen = (await page.evaluate(() => window.__seen)).filter((t) => t.startsWith("w"));
  const words = (text) => text.match(/w\d+/g).map((w) => Number(w.slice(1)));
  // Word by word: the first caption is one word, and each one after only adds
  // the next word (or drops a line that moved up), so nothing is rewritten.
  expect(words(seen[0])).toEqual([1]);
  for (let i = 1; i < seen.length; i++) {
    const before = words(seen[i - 1]);
    const after = words(seen[i]);
    expect(after[after.length - 1], seen[i]).toBeGreaterThan(before[before.length - 1]);
    for (let n = 1; n < after.length; n++) expect(after[n]).toBe(after[n - 1] + 1);
  }
  // One word at a time, at a steady pace: no caption adds more than one word.
  for (let i = 1; i < seen.length; i++) {
    const before = words(seen[i - 1]);
    const after = words(seen[i]);
    expect(after[after.length - 1] - before[before.length - 1], seen[i]).toBe(1);
  }
  // After the pause, w4 starts a new line, though there is room on w1-w3's.
  expect(seen.some((t) => t.split("|").some((line) => /w3_\S+ w4_/.test(line)))).toBe(false);
  expect(seen).toContainEqual(expect.stringMatching(/(^|\|)w1_en w2_en w3_en\|w4_en$/));
  // The video keeps its own sound.
  expect(await page.locator("#v1").evaluate((v) => v.muted)).toBe(false);
});

test("lines start at a fixed left edge, on a dark box that can be turned off", async ({ page }) => {
  await open(page);
  await turnOnCaptions(page);
  const first = captionText(page).locator(".fd-caption-line").first();
  await expect(first).toHaveText(/^w1_/, { timeout: CHUNK_TIMEOUT });
  // While words are added and lines change, every line starts at the same x.
  const lefts = new Set();
  for (let i = 0; i < 20; i++) {
    for (const box of await captionText(page).locator(".fd-caption-line").evaluateAll((els) =>
      // A line that is leaving (hidden mid-roll) has no box to measure.
      els.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.left)
    )) lefts.add(box);
    await page.waitForTimeout(50);
  }
  expect([...lefts]).toHaveLength(1);
  await expect(first).toHaveCSS("background-color", "rgba(8, 8, 8, 0.75)");
  await page.evaluate(() => window.__changeSettings({ captionBox: false }));
  await expect(first).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("the first time, a dialog explains how to choose the language", async ({ page }) => {
  await open(page, { settings: {} });
  await page.locator("#v1").dispatchEvent("mousemove");
  await page.locator('[data-fd-role="captions"]').click();
  const help = page.locator('[data-fd-role="caption-help"]');
  await expect(help.getByRole("heading", { name: "Captions" })).toBeVisible();
  await expect(help).toContainText("menu beside the CC button");
  await expect(help).toContainText("fixed list of words");
  await expect(help.getByRole("link", { name: "About the models" })).toHaveAttribute(
    "href",
    "https://alphacephei.com/vosk/"
  );
  await expect(workerFrame(page)).toHaveCount(0);
  await help.getByRole("checkbox").check();
  await help.getByRole("button", { name: "Got it" }).click();
  await expect(workerFrame(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.__fdExt.settings.current.hideCaptionHelp)).toBe(true);

  // Closing it instead leaves captions off.
  await page.evaluate(() => window.__fdExt.settings.save({ hideCaptionHelp: false }));
  await page.locator('[data-fd-role="captions"]').click();
  await expect(workerFrame(page)).toHaveCount(0);
  await page.locator('[data-fd-role="captions"]').click();
  await help.getByRole("button", { name: "Close" }).click();
  await expect(page.locator('[data-fd-role="captions"]')).toHaveAttribute("aria-pressed", "false");
  await expect(workerFrame(page)).toHaveCount(0);
});

test("English by default; the player's language menu switches the model and is saved", async ({
  page,
}) => {
  await open(page);
  const menu = page.locator('[data-fd-role="caption-language"]');
  await expect(menu).toBeHidden();
  await turnOnCaptions(page);
  await expect(menu).toBeVisible();
  await expect(menu).toHaveValue("en");
  await expect(captionText(page)).toContainText(/_en\b/u, { timeout: CHUNK_TIMEOUT });

  await menu.selectOption("pt");
  await expect(captionText(page)).toContainText(/_pt\b/u, { timeout: CHUNK_TIMEOUT });
  await expect(captionText(page)).not.toContainText(/_en\b/u);
  await expect(workerFrame(page)).toHaveCount(1);
  expect(await page.evaluate(() => window.__fdExt.settings.current.captionLanguage)).toBe("pt");

  await page.locator('[data-fd-role="captions"]').click();
  await expect(menu).toBeHidden();
});

test("starts in the language from the settings", async ({ page }) => {
  await open(page, { settings: { captionLanguage: "ja", hideCaptionHelp: true } });
  await turnOnCaptions(page);
  await expect(page.locator('[data-fd-role="caption-language"]')).toHaveValue("ja");
  await expect(captionText(page)).toContainText(/_ja\b/u, { timeout: CHUNK_TIMEOUT });
});

test("says when the model can't load and turns captions off", async ({ page }) => {
  await open(page, { mode: "fail" });
  await turnOnCaptions(page);
  await expect(captionText(page)).toHaveText("Captions unavailable");
  await expect(page.locator('[data-fd-role="captions"]')).toHaveAttribute("aria-pressed", "false");
  await expect(workerFrame(page)).toHaveCount(0);
});

test("says when the video's audio can't be read", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.captureStream = () => {
      throw new DOMException("cross-origin", "SecurityError");
    };
  });
  await open(page);
  await turnOnCaptions(page);
  await expect(captionText(page)).toHaveText("Can't caption this video");
  await expect(page.locator('[data-fd-role="captions"]')).toHaveAttribute("aria-pressed", "false");
  await expect(workerFrame(page)).toHaveCount(0);
});

test("pausing clears the shown caption", async ({ page }) => {
  await open(page);
  await turnOnCaptions(page);
  await expect(captionText(page)).toContainText("w1_", { timeout: CHUNK_TIMEOUT });
  await page.locator("#v1").evaluate((video) => video.pause());
  await expect(captionText(page)).toHaveText("");
});

test("turning captions off, Escape and Exit all close the model", async ({ page }) => {
  await open(page);
  await turnOnCaptions(page);
  await expect(workerFrame(page)).toHaveCount(1);
  await page.locator('[data-fd-role="captions"]').click();
  await expect(workerFrame(page)).toHaveCount(0);
  await expect(captionText(page)).toHaveCount(0);

  await turnOnCaptions(page);
  await expect(workerFrame(page)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(workerFrame(page)).toHaveCount(0);
  await expect(captionText(page)).toHaveCount(0);
  await expect(page.locator("#v1")).not.toHaveClass(/fd-captions-on/);

  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
  await turnOnCaptions(page);
  await expect(workerFrame(page)).toHaveCount(1);
  await page.locator('[data-fd-role="exit"]').click();
  await expect(workerFrame(page)).toHaveCount(0);
});

test("removing the video closes the model", async ({ page }) => {
  await open(page);
  await turnOnCaptions(page);
  await expect(workerFrame(page)).toHaveCount(1);
  await page.locator("#v1").evaluate((video) => video.remove());
  await expect(workerFrame(page)).toHaveCount(0);
});

test("captions are yellow with a black outline by default and follow the settings", async ({
  page,
}) => {
  await open(page);
  await turnOnCaptions(page);
  const text = captionText(page);
  await expect(text).toHaveCSS("color", "rgb(255, 212, 0)");
  await expect(text).toHaveCSS("-webkit-text-stroke-color", "rgb(0, 0, 0)");
  await expect(text).toHaveCSS("font-weight", "600");

  await page.evaluate(() => window.__changeSettings({ captionColor: "#ffffff" }));
  await expect(text).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("YouTube's own caption window is hidden while ours are on", async ({ page }) => {
  await open(page);
  const youtube = page.locator("#yt-captions");
  await expect(youtube).toBeVisible();
  await turnOnCaptions(page);
  await expect(youtube).toBeHidden();
  await page.locator('[data-fd-role="captions"]').click();
  await expect(youtube).toBeVisible();
});

test("caption settings are checked and fall back to the defaults", async ({ page }) => {
  await open(page);
  const current = await page.evaluate(async () => {
    const settings = window.__fdExt.settings;
    await settings.save({
      captionLanguage: "xx",
      captionSize: "huge",
      captionColor: "yellow",
      captionOutline: "#12AB34",
    });
    return settings.current;
  });
  expect(current).toMatchObject({
    captionLanguage: "en",
    captionSize: "medium",
    captionColor: "#ffd400",
    captionOutline: "#12ab34",
  });
});
