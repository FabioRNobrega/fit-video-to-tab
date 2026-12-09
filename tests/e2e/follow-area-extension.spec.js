// @ts-check
const { test, expect, chromium } = require("@playwright/test");
const path = require("path");

// The other tests load the scripts into the page. This one installs the real
// extension, because only there do Chrome's rules for extension code apply to
// loading MediaPipe, on a page that itself forbids scripts. It also checks that
// nothing leaves the device.
test("the installed extension can find faces, entirely locally", async () => {
  const extension = path.join(__dirname, "..", "..", "extension");
  const context = await chromium.launchPersistentContext("", {
    headless: false,
    args: [
      "--headless=new",
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  try {
    const page = await context.newPage();
    /** @type {string[]} */
    const requests = [];
    context.on("request", (request) => requests.push(request.url()));
    await page.route("https://video.test/", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" },
        body: '<video id="v1" width="320" height="180" muted></video>',
      })
    );
    await page.goto("https://video.test/");
    await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 360;
      const context = canvas.getContext("2d");
      setInterval(() => {
        for (let i = 0; i < 128; i++) {
          context.fillStyle = `hsl(${(i * 97) % 360} 50% ${20 + ((i * 37) % 60)}%)`;
          context.fillRect((i % 16) * 80, Math.floor(i / 16) * 45, 80, 45);
        }
      }, 33);
      const video = /** @type {HTMLVideoElement} */ (document.getElementById("v1"));
      video.srcObject = canvas.captureStream();
      await video.play();
    });
    await page.locator("#v1").hover();
    await page.locator('[data-fd-role="fill"]').click();
    // A fresh install asks for the interface language on the first fill.
    await page.getByRole("button", { name: "Continue" }).click();
    await page.mouse.move(600, 300);
    await page.mouse.move(610, 300);
    await page.locator('[data-fd-role="follow-area"]').click();
    const gotIt = page.getByRole("button", { name: "Got it" });
    await expect(gotIt).toHaveCSS("font-family", /Fit Video Body/);
    await expect
      .poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").length))
      .toBe(3);
    await gotIt.click();
    await expect(page.locator('[data-fd-role="follow-area"]')).toHaveAttribute("aria-pressed", "true", { timeout: 15000 });
    await page.mouse.move(500, 200);
    await page.mouse.down();
    await page.mouse.move(700, 400, { steps: 3 });
    await page.mouse.up();
    // The detector answered: there is no face here.
    await expect(page.locator('[data-fd-role="follow-message"]')).toContainText("No face found");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    expect(requests.some((url) => url.endsWith("face.tflite"))).toBe(true);
    expect(
      requests.filter((url) => !/^(chrome-extension:|data:|blob:|https:\/\/video\.test\/)/.test(url))
    ).toEqual([]);
  } finally {
    await context.close();
  }
});
