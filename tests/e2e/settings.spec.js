// @ts-check
const { test, expect } = require("@playwright/test");
const { serveRepoAtOrigin } = require("./helpers/serveRepoAtOrigin");
const { stubChrome } = require("./helpers/stubChrome");

// How saved settings affect pages. See Specs/20261203114606-settings-menu/.
const PAGE = "https://www.example.com/tests/fixtures/plain.html";

async function open(page, settings) {
  await serveRepoAtOrigin(page, "https://www.example.com/**");
  await stubChrome(page, { settings });
  await page.goto(PAGE);
}

async function enterFill(page) {
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
}

const change = (page, patch) => page.evaluate((p) => window.__changeSettings(p), patch);
const filter = (page) => page.locator("#v1").evaluate((el) => el.style.filter);

test("sites are hostnames without www, and subdomains stay separate", async ({ page }) => {
  await open(page);
  const keys = await page.evaluate(() =>
    ["https://www.YouTube.com/watch", "https://music.youtube.com/", "chrome://extensions"].map(
      window.__fdExt.settings.siteKey
    )
  );
  expect(keys).toEqual(["youtube.com", "music.youtube.com", null]);
});

test("a disabled site has no Fill button until it is enabled again", async ({ page }) => {
  await open(page, { disabledSites: ["example.com"] });
  const fillBtn = page.locator('[data-fd-role="fill"]');
  await page.locator("#v1").hover();
  await expect(fillBtn).toBeHidden();
  expect(
    await page.evaluate(() => window.__fdExt.fillVideo(document.querySelector("#v1")))
  ).toBe(false);

  await change(page, { disabledSites: [] });
  await expect(fillBtn).toBeVisible();
});

test("disabling the site exits the current fill", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await expect(page.locator("#v1")).toHaveClass(/fd-fill-active/);

  await change(page, { disabledSites: ["example.com"] });
  await expect(page.locator("#v1")).not.toHaveClass(/fd-fill-active/);
  await expect(page.locator('[data-fd-role="fill"]')).toBeHidden();
});

test("a fill starts from the saved defaults and never changes them", async ({ page }) => {
  await open(page, { startMuted: true, saturation: 130, brightness: 120 });
  await enterFill(page);
  expect(await page.locator("#v1").evaluate((el) => el.muted)).toBe(true);
  expect(await filter(page)).toBe("saturate(130%) brightness(120%)");

  await page.locator('[data-fd-role="brightness"]').fill("50");
  expect(await filter(page)).toBe("saturate(130%) brightness(50%)");
  await page.keyboard.press("Escape");
  await enterFill(page);
  expect(await filter(page)).toBe("saturate(130%) brightness(120%)");
  expect(await page.evaluate(() => window.__store.settings.brightness)).toBe(120);
});

test("a fill without user activation starts muted", async ({ page }) => {
  await open(page, { startMuted: false });
  // Not through page.evaluate: Playwright runs that with a user gesture.
  await page.addScriptTag({
    content: `
      Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: false } });
      window.__fdExt.fillVideo(document.querySelector("#v1"));`,
  });
  expect(await page.locator("#v1").evaluate((el) => el.muted)).toBe(true);
});

test("Instagram's automatic fill waits for settings and respects a disabled site", async ({ page }) => {
  await serveRepoAtOrigin(page, "https://www.instagram.com/**");
  await stubChrome(page, { settings: { disabledSites: ["instagram.com"] } });
  await page.goto("https://www.instagram.com/tests/fixtures/plain.html");
  await page.evaluate(() =>
    sessionStorage.setItem(
      "fdInstagramPendingFill",
      JSON.stringify({ targetPath: location.pathname, createdAt: Date.now(), muted: true })
    )
  );
  await page.addScriptTag({ url: "/extension/instagramFill.js" });
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("fdInstagramPendingFill")))
    .toBeNull();
  await expect(page.locator("#v1")).not.toHaveClass(/fd-fill-active/);
});

test("a fill starts at the saved zoom, kept within range, and never changes it", async ({ page }) => {
  await open(page, { zoom: 150 });
  const scale = () => page.locator("#v1").evaluate((el) => el.style.scale);
  await enterFill(page);
  expect(await scale()).toBe("1.5");
  await page.locator('[data-fd-role="zoom"]').fill("250");
  await page.keyboard.press("Escape");
  await enterFill(page);
  expect(await scale()).toBe("1.5");
  expect(await page.evaluate(() => window.__store.settings.zoom)).toBe(150);

  await page.keyboard.press("Escape");
  await change(page, { zoom: 20 });
  await enterFill(page);
  expect(await scale()).toBe("");
});

// Player colors. See Specs/20261204174129-player-color-themes/.
const role = (page, name) => page.locator(`[data-fd-role="${name}"]`);

// color-mix() results are reported as "color(srgb r g b / a)"; this paints
// them to compare plain 0-255 channels and an alpha.
const style = (locator, property) =>
  locator.evaluate((el, property) => {
    const context = document.createElement("canvas").getContext("2d");
    context.fillStyle = getComputedStyle(el)[property];
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return { rgb: [r, g, b], alpha: Math.round((a / 255) * 100) };
  }, property);

const SURFACES = [".fd-controls", ".fd-rail-left", ".fd-rail-right", ".fd-rail-top"];

test("the player is black and white by default, whatever the menu theme", async ({ page }) => {
  await open(page, { playerTheme: "constructor", playerBackground: "red;" });
  await page.locator("#v1").hover();
  const fill = role(page, "fill");
  await page.mouse.move(150, 150);
  expect(await style(fill, "backgroundColor")).toEqual({ rgb: [0, 0, 0], alpha: 55 });
  await fill.hover();
  expect(await style(fill, "backgroundColor")).toEqual({ rgb: [0, 0, 0], alpha: 75 });
  await fill.click();

  for (const theme of ["light", "dark"]) {
    await change(page, { theme });
    await page.emulateMedia({ colorScheme: theme });
    for (const surface of SURFACES) {
      const el = page.locator(surface);
      expect(await style(el, "backgroundColor")).toEqual({ rgb: [0, 0, 0], alpha: 75 });
      expect(await style(el, "borderTopColor")).toEqual({ rgb: [255, 255, 255], alpha: 18 });
    }
    await expect(role(page, "play-pause")).toHaveCSS("color", "rgb(255, 255, 255)");
    expect(await style(role(page, "speed"), "borderTopColor")).toEqual({
      rgb: [255, 255, 255],
      alpha: 40,
    });
  }
});

test("player colors reach a filled video without a reload", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await change(page, {
    playerTheme: "custom",
    playerBackground: "#ff0000",
    playerIcons: "#00ff00",
    playerBorder: "#0000ff",
    playerOpacity: 100,
  });
  for (const surface of SURFACES) {
    const el = page.locator(surface);
    expect(await style(el, "backgroundColor")).toEqual({ rgb: [255, 0, 0], alpha: 100 });
    await expect(el).toHaveCSS("border-top-color", "rgb(0, 0, 255)");
  }
  const message = role(page, "follow-message");
  expect(await style(message, "backgroundColor")).toEqual({ rgb: [255, 0, 0], alpha: 100 });
  await expect(message).toHaveCSS("color", "rgb(0, 255, 0)");
  for (const name of ["play-pause", "time-elapsed", "speed", "saturation-reset"]) {
    await expect(role(page, name)).toHaveCSS("color", "rgb(0, 255, 0)");
  }
  await expect(role(page, "scrub")).toHaveCSS("accent-color", "rgb(0, 255, 0)");

  await change(page, { playerTheme: "perene" });
  await expect(role(page, "play-pause")).toHaveCSS("color", "rgb(216, 172, 92)");
  await page.keyboard.press("Escape");
  await expect(role(page, "fill")).toHaveCSS("color", "rgb(216, 172, 92)");
  await expect(role(page, "fill")).toHaveCSS("border", "1px solid rgb(185, 138, 46)");
});

test("caption settings have defaults and are kept within range", async ({ page }) => {
  await open(page, {
    captionColor: "yellow",
    captionOutline: "#12AB34",
    captionSize: 900,
    captionBackgroundOpacity: -5,
  });
  const current = await page.evaluate(() => window.__fdExt.settings.ready.then(() => window.__fdExt.settings.current));
  expect(current).toMatchObject({
    captionColor: "#ffff00",
    captionOutline: "#12ab34",
    captionBackground: "#000000",
    captionBackgroundOpacity: 0,
    captionSize: 200,
  });
});
