// @ts-check
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { serveRepoAtOrigin } = require("./helpers/serveRepoAtOrigin");
const { stubChrome } = require("./helpers/stubChrome");

// The interface language. See Specs/20261209114939-interface-language-i18n/.
const EXTENSION = path.join(__dirname, "..", "..", "extension");
const PAGE = "https://www.example.com/tests/fixtures/plain.html";
const POPUP = "file://" + path.join(EXTENSION, "popup.html");
// The interface languages, from the one list in locales/index.js.
const CODES = JSON.parse(
  fs.readFileSync(path.join(EXTENSION, "locales", "index.js"), "utf8").match(/const CODES = (\[[^\]]*\])/)[1]
);

async function open(page, settings) {
  await serveRepoAtOrigin(page, "https://www.example.com/**");
  await stubChrome(page, { settings });
  await page.goto(PAGE);
}

async function enterFill(page) {
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
}

const role = (page, name) => page.locator(`[data-fd-role="${name}"]`);
const saved = (page) => page.evaluate(() => window.__store.settings);
const change = (page, patch) => page.evaluate((p) => window.__changeSettings(p), patch);

test("every language has every string", async ({ page }) => {
  await open(page);
  const missing = await page.evaluate(() => {
    const strings = window.__fdExt.i18n.strings;
    const keys = Object.keys(strings.en);
    return Object.fromEntries(
      Object.entries(strings).map(([lang, table]) => [
        lang,
        [...keys.filter((k) => !(k in table)), ...Object.keys(table).filter((k) => !(k in strings.en))],
      ])
    );
  });
  expect(missing).toEqual(Object.fromEntries(CODES.map((code) => [code, []])));
});

test("locales/index.js lists every language file, and the manifest loads the same", () => {
  const onDisk = fs
    .readdirSync(path.join(EXTENSION, "locales"))
    .filter((f) => f !== "index.js")
    .map((f) => f.replace(/\.js$/, ""))
    .sort();
  expect([...CODES].sort()).toEqual(onDisk);
  const wanted = [...CODES.map((c) => `locales/${c}.js`), "settings.js", "i18n.js"];
  const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSION, "manifest.json"), "utf8"));
  for (const entry of manifest.content_scripts) {
    if (!entry.js.includes("i18n.js")) continue;
    expect(entry.js.slice(0, wanted.length), "a manifest entry").toEqual(wanted);
  }
  // Pages load index.js, right before settings.js.
  const pages = { "popup.html": path.join(EXTENSION, "popup.html") };
  const fixtures = path.join(__dirname, "..", "fixtures");
  for (const f of fs.readdirSync(fixtures)) pages["fixtures/" + f] = path.join(fixtures, f);
  for (const [name, file] of Object.entries(pages)) {
    const list = [...fs.readFileSync(file, "utf8").matchAll(/<script src="([^"]+)"/g)].map((m) =>
      m[1].replace(/^.*extension\//, "")
    );
    if (!list.includes("i18n.js")) continue;
    expect(list.slice(list.indexOf("locales/index.js"), list.indexOf("locales/index.js") + 3), name).toEqual([
      "locales/index.js",
      "settings.js",
      "i18n.js",
    ]);
  }
});

test("the manifest's strings exist in every locale", () => {
  const manifest = fs.readFileSync(path.join(EXTENSION, "manifest.json"), "utf8");
  const names = [...manifest.matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]).sort();
  expect(names.length).toBeGreaterThan(0);
  expect(JSON.parse(manifest).default_locale).toBe("en");
  for (const locale of fs.readdirSync(path.join(EXTENSION, "_locales"))) {
    const file = path.join(EXTENSION, "_locales", locale, "messages.json");
    const messages = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(Object.keys(messages).sort(), locale).toEqual(names);
  }
});

test("FD.t follows the language, fills placeholders and falls back to English", async ({ page }) => {
  await open(page, { uiLanguage: "ja" });
  const result = await page.evaluate(() => {
    const FD = window.__fdExt;
    delete FD.i18n.strings.ja["controls.pause"];
    return [FD.t("controls.play"), FD.t("controls.pause"), FD.t("popup.enableSite", { name: "x.com" })];
  });
  expect(result).toEqual(["再生", "Pause", "x.com を有効にする"]);
});

test("the first language chosen sets the captions language, later ones don't", async ({ page }) => {
  await open(page, { uiLanguage: null });
  expect(await page.evaluate(() => window.__fdExt.settings.current.uiLanguage)).toBeNull();
  await page.evaluate(() => window.__fdExt.settings.save({ uiLanguage: "es" }));
  expect(await saved(page)).toMatchObject({ uiLanguage: "es", captionLanguage: "es" });
  await page.evaluate(() => window.__fdExt.settings.save({ uiLanguage: "pt" }));
  expect(await saved(page)).toMatchObject({ uiLanguage: "pt", captionLanguage: "es" });
  await page.evaluate(() => window.__fdExt.settings.save({ uiLanguage: "xx" }));
  // An unknown language isn't one: the viewer is asked again.
  expect((await saved(page)).uiLanguage).toBeNull();
});

test("without saved settings storage the interface is English", async ({ page }) => {
  await serveRepoAtOrigin(page, "https://www.example.com/**");
  await page.goto(PAGE);
  expect(await page.evaluate(() => window.__fdExt.settings.current.uiLanguage)).toBe("en");
  await enterFill(page);
  await expect(role(page, "language-picker")).toHaveCount(0);
});

test("a labeled control bar in Japanese keeps its roles", async ({ page }) => {
  await open(page, { uiLanguage: "ja" });
  await page.locator("#v1").hover();
  await expect(role(page, "fill")).toHaveAttribute("aria-label", "動画をタブいっぱいに表示");
  await role(page, "fill").click();
  await expect(role(page, "language-picker")).toHaveCount(0);
  await expect(role(page, "play-pause")).toHaveAttribute("aria-label", "再生");
  await expect(role(page, "exit")).toHaveAttribute("aria-label", "フィット表示を終了");
  await expect(role(page, "speed")).toHaveAttribute("aria-label", "再生速度");
  await expect(role(page, "zoom-reset")).toHaveAttribute("title", "ズームをリセット");
  await expect(role(page, "follow-area")).toHaveAttribute("title", "顔追跡をオン");
});

test("changing the language relabels an open control bar", async ({ page }) => {
  await open(page);
  await enterFill(page);
  await expect(role(page, "mute")).toHaveAttribute("aria-label", /Mute|Unmute/);
  await change(page, { uiLanguage: "es" });
  await expect(role(page, "play-pause")).toHaveAttribute("aria-label", "Reproducir");
  await expect(role(page, "skip-back")).toHaveAttribute("aria-label", "Retroceder 10 segundos");
  await expect(role(page, "fill")).toHaveAttribute("aria-label", "Llenar la pestaña con el video");
});

test.describe("first fill", () => {
  test.use({ locale: "ja-JP" });

  test("asks for the language over the filled video and applies the choice", async ({ page }) => {
    await open(page, { uiLanguage: null });
    await enterFill(page);
    await expect(page.locator("#v1")).toHaveClass(/fd-fill-active/);
    const dialog = page.getByRole("dialog", { name: "Choose your language" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "日本語" })).toBeChecked();
    await dialog.getByRole("button", { name: "Continue" }).click();
    expect(await saved(page)).toMatchObject({ uiLanguage: "ja", captionLanguage: "ja" });
    await expect(role(page, "play-pause")).toHaveAttribute("aria-label", "再生");
    await expect(role(page, "language-picker")).toHaveCount(0);
  });

  test("closing the dialog keeps English, and fill mode stays on", async ({ page }) => {
    await open(page, { uiLanguage: null });
    await enterFill(page);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await saved(page)).toMatchObject({ uiLanguage: "en", captionLanguage: "en" });
    await expect(page.locator("#v1")).toHaveClass(/fd-fill-active/);
  });
});

test.describe("popup first run", () => {
  test.use({ locale: "es-ES" });

  test("shows only the language picker until a language is chosen", async ({ page }) => {
    await stubChrome(page, { settings: { uiLanguage: null } });
    await page.goto(POPUP);
    await expect(page.locator("body")).toBeVisible();
    await expect(page.locator("#language-picker")).toBeVisible();
    await expect(page.getByRole("tablist")).toBeHidden();
    await expect(page.locator("main")).toBeHidden();
    const radios = page.locator('[name="picker-language"]');
    await expect(radios).toHaveCount(CODES.length);
    await expect(page.getByRole("radio", { name: "Español" })).toBeChecked();

    await page.locator("#picker-languages").getByText("日本語").click();
    await page.locator("#picker-continue").click();
    expect(await saved(page)).toMatchObject({ uiLanguage: "ja", captionLanguage: "ja" });
    await expect(page.locator("#language-picker")).toBeHidden();
    await expect(page.getByRole("tab", { name: "一般" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(page.getByRole("switch", { name: "このサイトで動画をフィット" })).toBeVisible();
    await expect(page.locator("#caption-language")).toHaveValue("ja");
  });

  test("the interface language can be changed later without changing captions", async ({ page }) => {
    await stubChrome(page, { settings: { uiLanguage: "en", captionLanguage: "ja" } });
    await page.goto(POPUP);
    await expect(page.locator("#language-picker")).toBeHidden();
    await page.getByLabel("Interface language").selectOption("pt");
    await expect(page.getByRole("tab", { name: "Geral" })).toBeVisible();
    await expect(page.getByLabel("Idioma da interface")).toHaveValue("pt");
    expect(await saved(page)).toMatchObject({ uiLanguage: "pt", captionLanguage: "ja" });
  });
});

// Longer languages must wrap or move, never spill out of their box or get cut.
for (const lang of CODES) {
  test(`the popup's layout holds in ${lang}`, async ({ page }) => {
    await stubChrome(page, { settings: { uiLanguage: lang, playerTheme: "custom" } });
    await page.goto(POPUP);
    await expect(page.locator("body")).toBeVisible();
    const problems = [];
    for (const tab of ["general-tab", "player-tab", "captions-tab"]) {
      await page.locator("#" + tab).click();
      problems.push(
        ...(await page.evaluate(() => {
          const found = [];
          const width = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > width) found.push("page scrolls sideways");
          const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
          for (const el of document.querySelectorAll("body *")) {
            if (!visible(el) || el.closest("svg")) continue;
            const box = el.closest("section, fieldset, header, footer, [role=tablist]");
            if (!box || box === el) continue;
            const r = el.getBoundingClientRect();
            const b = box.getBoundingClientRect();
            const name = `${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 30)}"`;
            if (r.right > b.right + 0.5 || r.left < b.left - 0.5) found.push(name + " leaves its box");
            const style = getComputedStyle(el);
            if (style.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1 && el.tagName !== "MAIN") {
              found.push(name + " is cut");
            }
          }
          return found;
        }))
      );
    }
    expect([...new Set(problems)]).toEqual([]);
  });
}
