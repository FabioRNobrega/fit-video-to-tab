// @ts-check
const { test, expect } = require("@playwright/test");
const path = require("path");
const { stubChrome } = require("./helpers/stubChrome");

// Captions the viewer turned on in YouTube stay visible over a filled video,
// in the extension's own caption layer (captionOverlay.js, youtubeCaptions.js),
// and the bar's CC button turns YouTube's captions on and off.
// See Specs/20261210103806-youtube-caption-overlay/.
const root = path.join(__dirname, "../..");
const entries = require("../../extension/manifest.json").content_scripts;
const scripts = [
  ...entries.find((e) => e.matches.includes("<all_urls>")).js,
  ...entries.find((e) => e.matches.includes("*://*.youtube.com/*")).js,
];

const video = (page) => page.locator("video.html5-main-video");
const layer = (page) => page.locator('[data-fd-role="captions"]');
const ccButton = (page) => page.locator('[data-fd-role="captions-toggle"]');
const container = (page) => page.locator(".ytp-caption-window-container");

async function open(page, settings) {
  await stubChrome(page, { settings });
  await page.route("https://www.youtube.com/**", (route) =>
    route.fulfill({ path: path.join(root, "tests/fixtures/youtube-captions.html") })
  );
  await page.goto("https://www.youtube.com/watch?v=test");
  for (const file of scripts) {
    await page.addScriptTag({ path: path.join(root, "extension", file) });
  }
}

async function enterFill(page) {
  await video(page).hover();
  await page.locator('[data-fd-role="fill"]').click();
  await expect(video(page)).toHaveClass(/fd-fill-active/);
}

const pressC = (page) => page.evaluate(() => window.__pressC());

test("captions turned on in YouTube keep showing while filled", async ({ page }) => {
  await open(page);
  await pressC(page);
  await container(page).evaluate((el) => (el.style.cssText = "color: red;"));
  const before = await container(page).evaluate((el) => el.style.cssText);
  await enterFill(page);

  await expect(layer(page)).toBeVisible();
  await expect(layer(page).locator(".fd-caption-line")).toHaveText(["Hello world", "Second line"]);
  expect(await container(page).evaluate((el) => el.style.visibility)).toBe("hidden");

  await page.evaluate(() => window.__setCaptions([["Next"], ["caption", "here"]]));
  await expect(layer(page).locator(".fd-caption-line")).toHaveText(["Next", "caption here"]);

  await page.keyboard.press("Escape");
  await expect(layer(page)).toHaveCount(0);
  expect(await container(page).evaluate((el) => el.style.cssText)).toBe(before);
});

test("nothing shows while CC is off, and the extension never turns it on", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await expect(layer(page)).toBeHidden();
  await expect(ccButton(page)).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => window.__ccClicks || 0)).toBe(0);
});

test("the CC button turns YouTube's captions on and off", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await video(page).hover();
  await expect(ccButton(page)).toBeVisible();
  await expect(ccButton(page)).toHaveAttribute("aria-label", "Turn captions on");

  await ccButton(page).click();
  expect(await page.evaluate(() => window.__ccClicks)).toBe(1);
  await expect(ccButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(ccButton(page)).toHaveAttribute("aria-label", "Turn captions off");
  await expect(layer(page)).toBeVisible();
  // The container appeared after fill started, and is hidden too.
  expect(await container(page).evaluate((el) => el.style.visibility)).toBe("hidden");

  await ccButton(page).click();
  await expect(ccButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(layer(page)).toBeHidden();
});

test("the CC button follows YouTube's `c` key", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await pressC(page);
  await expect(ccButton(page)).toHaveAttribute("aria-pressed", "true");
  await pressC(page);
  await expect(ccButton(page)).toHaveAttribute("aria-pressed", "false");
});

test("the CC button hides on videos without captions", async ({ page }) => {
  await open(page);
  await page.locator(".ytp-subtitles-button").evaluate((el) => (el.style.display = "none"));
  await enterFill(page);
  await video(page).hover();
  await expect(page.locator('[data-fd-role="play-pause"]')).toBeVisible();
  await expect(ccButton(page)).toBeHidden();

  await page.locator(".ytp-subtitles-button").evaluate((el) => (el.style.display = ""));
  await expect(ccButton(page)).toBeVisible();
  await page.locator(".ytp-subtitles-button").evaluate((el) => el.setAttribute("aria-disabled", "true"));
  await expect(ccButton(page)).toBeHidden();
});

test("default style: yellow text, black outline, no background, Roboto", async ({ page }) => {
  await open(page);
  await pressC(page);
  await enterFill(page);
  const line = layer(page).locator(".fd-caption-line").first();
  const style = await line.evaluate((el) => {
    const s = getComputedStyle(el);
    return { color: s.color, background: s.backgroundColor, shadow: s.textShadow, font: s.fontFamily };
  });
  expect(style.color).toBe("rgb(255, 255, 0)");
  expect(style.background).toBe("rgba(0, 0, 0, 0)");
  expect(style.shadow).toContain("rgb(0, 0, 0)");
  expect(style.font.startsWith("Roboto")).toBe(true);
  await expect(layer(page)).toHaveAttribute("aria-live", "polite");
  expect(await layer(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
});

test("captions sit above the bar while it shows, and lower when it hides", async ({ page }) => {
  await open(page);
  await pressC(page);
  await enterFill(page);
  const bar = page.locator(".fd-controls");
  await video(page).hover({ position: { x: 100, y: 100 } });
  await expect(bar).toHaveClass(/is-visible/);
  await page.waitForTimeout(300); // the move transition
  const barBox = await bar.boundingBox();
  const shown = await layer(page).boundingBox();
  expect(shown.y + shown.height).toBeLessThanOrEqual(barBox.y);

  await bar.evaluate((el) => el.classList.remove("is-visible"));
  await page.waitForTimeout(300);
  const hidden = await layer(page).boundingBox();
  expect(hidden.y).toBeGreaterThan(shown.y);
});

test("style changes apply at once while filled", async ({ page }) => {
  await open(page);
  await pressC(page);
  await enterFill(page);
  await page.evaluate(() =>
    window.__changeSettings({ captionColor: "#00ff00", captionBackgroundOpacity: 100 })
  );
  const line = layer(page).locator(".fd-caption-line").first();
  await expect(line).toHaveCSS("color", "rgb(0, 255, 0)");
  await expect(line).toHaveCSS("background-color", "rgb(0, 0, 0)");
});

test("removing the video removes the caption layer and restores YouTube's", async ({ page }) => {
  await open(page);
  await pressC(page);
  await enterFill(page);
  await expect(layer(page)).toBeVisible();
  await video(page).evaluate((el) => el.remove());
  await expect(layer(page)).toHaveCount(0);
  expect(await container(page).evaluate((el) => el.style.visibility)).toBe("");
});

test("any registered source drives the layer, without YouTube code", async ({ page }) => {
  await page.goto("file://" + path.join(root, "tests/fixtures/plain.html"));
  await page.evaluate(() => {
    window.__fdExt.captionSources.register({
      id: "fake",
      matches: (v) => v.id === "v1",
      start(v, onLines) {
        window.__emit = onLines;
        return () => (window.__stopped = true);
      },
    });
  });
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
  await page.evaluate(() => window.__emit(["From a fake source"]));
  await expect(layer(page)).toHaveText("From a fake source");
  // No control: no CC button.
  await expect(ccButton(page)).toBeHidden();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.__stopped)).toBe(true);
});
