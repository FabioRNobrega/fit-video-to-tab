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
  await open(page, { startMuted: false, saturation: 130, brightness: 120 });
  await enterFill(page);
  expect(await page.locator("#v1").evaluate((el) => el.muted)).toBe(false);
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
