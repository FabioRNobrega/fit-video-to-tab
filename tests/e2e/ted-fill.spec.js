// @ts-check
const { test, expect } = require("@playwright/test");
const path = require("path");

// TED talk pages (extension/tedFill.js): the talk player's Fill button shows
// without hover, because TED's pre-roll ad frame swallows pointer events over
// the video. Other videos keep the hover reveal.
const root = path.join(__dirname, "../..");
const scripts = require("../../extension/manifest.json").content_scripts.find((entry) =>
  entry.matches.includes("<all_urls>")
).js;

test.beforeEach(async ({ page }) => {
  await page.route("https://www.ted.com/**", (route) =>
    route.fulfill({ path: path.join(root, "tests/fixtures/ted-talk.html") })
  );
  await page.goto("https://www.ted.com/talks/test");
  for (const file of scripts) {
    await page.addScriptTag({ path: path.join(root, "extension", file) });
  }
});

test("the talk video's Fill button shows without hover and fills it", async ({ page }) => {
  await page.mouse.move(900, 700); // away from every video
  const buttons = page.locator('[data-fd-role="fill"]');
  await expect(buttons).toHaveCount(3);
  const visible = page.locator('[data-fd-role="fill"]:not([hidden])');
  await expect(visible).toHaveCount(1);

  const talk = page.locator("#video");
  const box = await talk.boundingBox();
  const button = await visible.boundingBox();
  expect(Math.abs(button.x - box.x)).toBeLessThan(20);
  expect(Math.abs(button.y - box.y)).toBeLessThan(20);

  await visible.click();
  await expect(talk).toHaveClass(/fd-fill-active/);
});

test("other videos on the page still need hover", async ({ page }) => {
  await page.mouse.move(900, 700);
  await page.locator("#other").hover();
  await expect(page.locator('[data-fd-role="fill"]:not([hidden])')).toHaveCount(2);
});
