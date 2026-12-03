// @ts-check
const { test, expect } = require("@playwright/test");
const path = require("path");
const { stubChrome } = require("./helpers/stubChrome");

// The toolbar popup. See Specs/20261203114606-settings-menu/.
const POPUP = "file://" + path.join(__dirname, "..", "..", "extension", "popup.html");

async function open(page, options) {
  await stubChrome(page, options);
  await page.goto(POPUP);
  await expect(page.locator("body")).toBeVisible();
}

const saved = (page) => page.evaluate(() => window.__store.settings);

test("shows the version and turns the current site off and on", async ({ page }) => {
  await open(page, { tabUrl: "https://www.YouTube.com/watch?v=1" });
  await expect(page.locator("#version")).toHaveText("v9.9.9");
  await expect(page.locator("#site-name")).toHaveText("youtube.com");
  await expect(page.getByText("No disabled sites.")).toBeVisible();

  const toggle = page.getByRole("switch", { name: "Fit videos on this site" });
  await expect(toggle).toBeChecked();
  await toggle.focus();
  await page.keyboard.press("Space");
  expect((await saved(page)).disabledSites).toEqual(["youtube.com"]);
  await expect(page.locator("#disabled-sites li")).toHaveCount(1);

  await toggle.click();
  expect((await saved(page)).disabledSites).toEqual([]);
});

test("lists disabled sites alphabetically and re-enables one", async ({ page }) => {
  await open(page, { settings: { disabledSites: ["x.com", "a.com"] } });
  await expect(page.locator("#disabled-sites li span")).toHaveText(["a.com", "x.com"]);
  await page.getByRole("button", { name: "Enable a.com" }).click();
  expect((await saved(page)).disabledSites).toEqual(["x.com"]);
});

test("explains pages without a site but keeps the defaults usable", async ({ page }) => {
  await open(page, { tabUrl: "chrome://extensions" });
  await expect(page.locator("#site-enabled")).toBeDisabled();
  await expect(page.locator("#site-note")).toBeVisible();
  await expect(page.locator("#saturation")).toBeEnabled();
});

test("saves and resets the playback defaults", async ({ page }) => {
  await open(page);
  await page.getByRole("switch", { name: "Start muted" }).click();
  for (const [name, max] of [["saturation", "300"], ["brightness", "200"], ["zoom", "300"]]) {
    await expect(page.locator("#" + name)).toHaveAttribute("max", max);
    await page.locator("#" + name).focus();
    await page.keyboard.press("End");
    await expect(page.locator(`#${name}-value`)).toHaveText(max + "%");
  }
  expect(await saved(page)).toMatchObject({ startMuted: true, saturation: 300, brightness: 200, zoom: 300 });

  await page.locator("#saturation-reset").click();
  await page.locator("#brightness-reset").click();
  await page.locator("#zoom-reset").click();
  expect(await saved(page)).toMatchObject({ saturation: 100, brightness: 100, zoom: 100 });
});

test("the theme follows the system until one is chosen", async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const LIGHT = "rgb(239, 227, 198)";
  const DARK = "rgb(13, 21, 18)";

  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  expect(await background()).toBe(DARK);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await background()).toBe(LIGHT);

  await page.getByText("Dark", { exact: true }).click();
  expect(await background()).toBe(DARK);
  expect((await saved(page)).theme).toBe("dark");
});

test("a saved theme is applied on opening", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, { settings: { theme: "light" } });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
});

test("the footer shows the privacy note and credits, within Chrome's popup height", async ({ page }) => {
  await open(page, {
    tabUrl: "chrome://extensions",
    settings: { disabledSites: ["a.com", "b.com", "c.com", "d.com"] },
  });
  await expect(page.locator("footer")).toContainText("Private · local only");
  await expect(page.locator("footer")).toContainText("We never access your data.");
  await expect(page.locator("footer")).toContainText("Copyright © 2026 PereneTech.");
  expect(await page.evaluate(() => document.body.offsetHeight)).toBeLessThanOrEqual(600);
});

test("the face tracking box is off until turned on", async ({ page }) => {
  await open(page);
  const toggle = page.getByRole("switch", { name: "Show face tracking box (debug)" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  expect((await saved(page)).showFollowBox).toBe(true);
});
