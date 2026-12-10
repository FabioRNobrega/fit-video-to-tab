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
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 360, height: 100 });
  expect(await height()).toBeLessThanOrEqual(600);
  await page.getByRole("tab", { name: "Player" }).click();
  await page.getByText("Custom", { exact: true }).click();
  await page.locator("#playerIcons").fill("red");
  await page.keyboard.press("Tab");
  expect(await height()).toBeLessThanOrEqual(600);
});

test("the face tracking box is off until turned on", async ({ page }) => {
  await open(page);
  const toggle = page.getByRole("switch", { name: "Show face tracking box (debug)" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  expect((await saved(page)).showFollowBox).toBe(true);
});

// Player colors. See Specs/20261204174129-player-color-themes/.
async function openPlayerTab(page, settings) {
  await open(page, { settings });
  await page.getByRole("tab", { name: "Player" }).click();
}

test("the tabs work by keyboard and keep the menu theme in General", async ({ page }) => {
  await open(page);
  const theme = page.getByRole("radio", { name: "Light" });
  await expect(theme).toBeVisible();
  await expect(page.locator("#player-panel")).toBeHidden();

  await page.getByRole("tab", { name: "General" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Player" })).toBeFocused();
  await expect(page.locator("#player-panel")).toBeVisible();
  await expect(theme).toBeHidden();
  await page.keyboard.press("ArrowLeft");
  await expect(theme).toBeVisible();
});

test("player presets change the preview but not the menu", async ({ page }) => {
  await openPlayerTab(page);
  const preview = page.locator("#player-preview");
  const menu = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const before = await menu();
  await expect(page.getByRole("radio", { name: "Black & white" })).toBeChecked();
  await expect(preview).toHaveCSS("color", "rgb(255, 255, 255)");

  await expect(page.locator('[name="player-theme"]')).toHaveCount(3);
  await page.getByText("Perene", { exact: true }).click();
  expect((await saved(page)).playerTheme).toBe("perene");
  await expect(preview).toHaveCSS("color", "rgb(216, 172, 92)");
  expect(await menu()).toBe(before);
});

test("custom colors accept only six-digit hex and are remembered", async ({ page }) => {
  await openPlayerTab(page);
  const background = page.locator("#playerBackground");
  await expect(background).toBeHidden();
  await page.getByText("Custom", { exact: true }).click();
  await expect(background).toHaveValue("#000000");
  await expect(page.locator("#playerBorder")).toHaveValue("#2E2E2E");

  for (const text of ["2F7A4F", "#2f7a4f"]) {
    await background.fill(text);
    await background.press("Tab");
    await expect(background).toHaveValue("#2F7A4F");
    expect((await saved(page)).playerBackground).toBe("#2f7a4f");
  }
  for (const text of ["#12", "red", "#11223344"]) {
    await background.fill(text);
    await background.press("Tab");
    await expect(page.locator("#hex-error")).toContainText("six digits");
    expect((await saved(page)).playerBackground).toBe("#2f7a4f");
  }

  await page.locator("#playerBackground-picker").fill("#102030");
  await expect(background).toHaveValue("#102030");
  await expect(page.locator("#hex-error")).toBeEmpty();
  await page.getByText("Perene", { exact: true }).click();
  await expect(background).toBeHidden();
  await page.getByText("Custom", { exact: true }).click();
  await expect(background).toHaveValue("#102030");
});

test("player opacity stays between 30% and 100% and resets to 75%", async ({ page }) => {
  await openPlayerTab(page, { playerOpacity: 120 });
  const slider = page.locator("#playerOpacity");
  await expect(slider).toHaveValue("100");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("30");
  expect((await saved(page)).playerOpacity).toBe(30);
  await expect(page.locator("#player-preview")).toHaveCSS("background-color", /0\.3\)$/);
  await page.locator("#playerOpacity-reset").click();
  expect((await saved(page)).playerOpacity).toBe(75);
});

test("saves caption settings and shows them in the preview", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Player" }).click();
  await expect(page.getByText("Captions work on YouTube only for now.")).toBeVisible();
  await expect(page.locator("#captionColor")).toHaveValue("#FFFF00");
  await expect(page.locator("#caption-preview span")).toHaveCSS("color", "rgb(255, 255, 0)");
  await expect(page.locator("#caption-preview span")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await page.locator("#captionColor").fill("#00FF00");
  await page.locator("#captionSize").focus();
  await page.keyboard.press("End");
  await expect(page.locator("#captionSize-value")).toHaveText("200%");
  expect(await saved(page)).toMatchObject({ captionColor: "#00ff00", captionSize: 200 });
  await expect(page.locator("#caption-preview span")).toHaveCSS("color", "rgb(0, 255, 0)");

  await page.locator("#captionSize-reset").click();
  expect((await saved(page)).captionSize).toBe(100);
});

test("each player theme has its own default opacity", async ({ page }) => {
  await openPlayerTab(page);
  await page.getByRole("radio", { name: "Perene" }).check();
  expect(await saved(page)).toMatchObject({ playerTheme: "perene", playerOpacity: 85 });
  await expect(page.locator("#playerOpacity-value")).toHaveText("85%");

  await page.locator("#playerOpacity").focus();
  await page.keyboard.press("Home");
  expect((await saved(page)).playerOpacity).toBe(30);
  await page.locator("#playerOpacity-reset").click();
  expect((await saved(page)).playerOpacity).toBe(85);

  await page.getByRole("radio", { name: "Black & white" }).check();
  expect((await saved(page)).playerOpacity).toBe(75);
});
