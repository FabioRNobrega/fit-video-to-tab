const { test, expect } = require("@playwright/test");
const path = require("path");

const root = path.join(__dirname, "../..");
// The <all_urls> entry, which loads content.js.
const scripts = require("../../extension/manifest.json").content_scripts.find((entry) =>
  entry.js.includes("content.js")
).js;

test.beforeEach(async ({ page }) => {
  await page.route("https://www.netflix.com/**", (route) => route.fulfill({
    path: path.join(root, "tests/fixtures/netflix-watch.html"),
  }));
  await page.goto("https://www.netflix.com/watch/test");
  for (const file of scripts) {
    await page.addScriptTag({ path: path.join(root, "extension", file) });
  }
});

test("Fill is visible beside Back and repositions when Netflix hides it", async ({ page }) => {
  const fill = page.getByRole("button", { name: "Fill video" });
  const back = page.locator('[data-uia="control-back"]');
  await expect(fill).toBeVisible();
  expect((await fill.boundingBox()).x).toBe(80);
  await back.evaluate((el) => { el.hidden = true; });
  await expect(fill).toHaveCSS("left", "96px");
  await back.evaluate((el) => { el.hidden = false; });
  await expect(fill).toHaveCSS("left", "80px");
  await back.click();
  await expect(page).toHaveURL(/\/browse$/);
  await page.evaluate(() => history.pushState(null, "", "/watch/next"));
  await expect(fill).toBeVisible();
  await page.evaluate(() => {
    const settings = window.__fdExt.settings;
    return settings.save({ disabledSites: [settings.siteKey(location.href)] });
  });
  await expect(fill).toBeHidden();
});

test("Netflix Fill fits the whole picture above native controls and cleans up on exit", async ({ page }) => {
  const fill = page.getByRole("button", { name: "Fill video" });
  const video = page.locator("video");
  const exit = page.locator('[data-fd-role="exit"]');
  await video.evaluate((el) => Object.defineProperty(el, "duration", { value: 120 }));
  await fill.click();
  await expect(video).toHaveClass(/fd-fill-active/);
  await expect(exit).toBeVisible();
  for (const role of ["scrub", "skip-back", "skip-forward", "marker-a", "marker-b"]) {
    await expect(page.locator(`[data-fd-role="${role}"]`)).toBeEnabled();
  }
  await expect(page.locator('[data-fd-role="ab-loop"]')).toBeDisabled();
  for (const role of ["speed", "mute", "zoom", "saturation", "brightness"]) {
    await expect(page.locator(`[data-fd-role="${role}"]`)).toBeEnabled();
  }
  await expect(page.locator('[data-fd-role="time-duration"]')).toHaveText("2:00");
  expect(await video.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(video).toHaveCSS("object-fit", "contain");
  const canvas = page.locator('[data-uia="video-canvas"]');
  await expect(canvas).toHaveCSS("translate", "none");
  expect(await page.locator(".native-controls").evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + 2)?.tagName;
  })).toBe("VIDEO");
  await video.evaluate((el) => el.style.setProperty("width", "50vw", "important"));
  await expect(video).toHaveCSS("width", `${page.viewportSize().width}px`);
  await page.mouse.move(100, page.viewportSize().height - 4);
  await exit.click();
  await expect(video).not.toHaveClass(/fd-fill-active/);
  await expect(video).toHaveCSS("top", "80px");
  await expect(canvas).toHaveCSS("translate", "12px");
  await fill.focus();
  await page.keyboard.press("Enter");
  await expect(exit).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(exit).toHaveCount(0);
  await fill.click();
  await video.evaluate((el) => el.replaceWith(document.createElement("video")));
  await expect(exit).toHaveCount(0);
  await expect(fill).toBeVisible();
  await fill.click();
  await page.evaluate(() => history.pushState(null, "", "/browse"));
  await expect(exit).toHaveCount(0);
});
