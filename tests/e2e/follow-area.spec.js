// @ts-check
const { test, expect } = require("@playwright/test");
const { serveRepoAtOrigin } = require("./helpers/serveRepoAtOrigin");
const { stubChrome } = require("./helpers/stubChrome");

// Follow Area (extension/followArea.js, faceTracker.js, followHelp.js), see
// Specs/20261203154157-follow-area/. The video plays a canvas that the tests
// animate, so faces are found in real decoded frames: a portrait moves over a busy
// background in a picture twice as wide as the view.
// Served over http, as modules can't be imported from file://.
const FIXTURE = "http://localhost/tests/fixtures/drag.html";
const WIDTH = 1280;

async function open(page, settings = {}) {
  await serveRepoAtOrigin(page, "http://localhost/**");
  await stubChrome(page, {
    settings: { hideFollowHelp: true, showFollowBox: true, ...settings },
  });
  await page.goto(FIXTURE);
  await page.evaluate(async (width) => {
    const photo = new Image();
    photo.src = "/tests/fixtures/astronaut.jpg"; // NASA portrait, public domain
    await photo.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = 360;
    const context = canvas.getContext("2d");

    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const background = Array.from({ length: 160 }, () => [
      random() * width,
      random() * 360,
      20 + random() * 80,
      20 + random() * 60,
      `hsl(${random() * 360} 30% ${25 + random() * 35}%)`,
    ]);

    // The face's center and width.
    const scene = (window.scene = { x: 640, y: 110, size: 60, visible: true });
    setInterval(() => {
      context.fillStyle = "#445";
      context.fillRect(0, 0, width, 360);
      background.forEach(([x, y, w, h, color]) => {
        context.fillStyle = color;
        context.fillRect(x, y, w, h);
      });
      if (!scene.visible) return;
      const side = scene.size / 0.25;
      context.drawImage(photo, scene.x - side * 0.44, scene.y - side * 0.22, side, side);
    }, 33);

    // Moves the person there evenly.
    window.moveTo = (to, duration) =>
      new Promise((resolve) => {
        const from = { ...scene };
        const start = performance.now();
        const timer = setInterval(() => {
          const progress = Math.min(1, (performance.now() - start) / duration);
          for (const key of Object.keys(to)) {
            scene[key] = from[key] + (to[key] - from[key]) * progress;
          }
          if (progress < 1) return;
          clearInterval(timer);
          resolve();
        }, 16);
      });

    const video = document.getElementById("v1");
    video.muted = true;
    video.srcObject = canvas.captureStream();
    await video.play();
  }, WIDTH);
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
}

const toggle = (page) => page.locator('[data-fd-role="follow-area"]');
const box = (page) => page.locator('[data-fd-role="follow-box"]');
const message = (page) => page.locator('[data-fd-role="follow-message"]');
const expectOn = (page) =>
  expect(toggle(page)).toHaveAttribute("aria-pressed", "true", { timeout: 15000 });

async function clickToggle(page) {
  await page.mouse.move(600, 300);
  await page.mouse.move(610, 300);
  await toggle(page).click();
}

async function turnOn(page) {
  await clickToggle(page);
  await expectOn(page);
}

async function drag(page, fromX, fromY, toX, toY) {
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  await page.mouse.move(toX, toY, { steps: 3 });
  await page.mouse.up();
}

// The face's and the box's centers and sizes, in viewport pixels.
function measure(page) {
  return page.evaluate((width) => {
    const video = document.getElementById("v1");
    const zoom = parseFloat(video.style.scale) || 1;
    const scale = (innerHeight / 360) * zoom;
    const [px, py] = (video.style.objectPosition || "50% 50%").split(" ").map(parseFloat);
    const left = (px / 100) * (innerWidth - width * scale);
    const top = (py / 100) * (innerHeight - 360 * scale);
    const host = [...document.body.children].find((el) =>
      el.shadowRoot?.querySelector('[data-fd-role="follow-box"]')
    );
    const el = host.shadowRoot.querySelector('[data-fd-role="follow-box"]');
    const r = el.getBoundingClientRect();
    return {
      faceX: left + window.scene.x * scale,
      faceY: top + window.scene.y * scale,
      faceSize: window.scene.size * scale,
      x: r.left + r.width / 2,
      width: r.width,
      height: r.height,
      state: el.dataset.state,
      positionX: px,
    };
  }, WIDTH);
}

async function followFace(page) {
  await turnOn(page);
  const { faceX, faceY, faceSize } = await measure(page);
  const half = faceSize / 2;
  await drag(page, faceX - half, faceY - half, faceX + half, faceY + half);
  await expect(message(page)).toHaveText("Following this person.");
}

// In the calm zone, the middle third of the view.
async function expectCentered(page) {
  await expect
    .poll(async () => Math.abs((await measure(page)).faceX - 640))
    .toBeLessThan(230);
}

test("the toggle starts off, and a click selects nothing", async ({ page }) => {
  await open(page);
  await expect(toggle(page)).toHaveAttribute("aria-label", "Follow Area");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(toggle(page)).toHaveAttribute("title", "Enable Face Tracking");
  await turnOn(page);
  await expect(toggle(page)).toHaveAttribute("title", "Disable Face Tracking");
  await page.mouse.click(640, 360);
  await expect(box(page)).toBeHidden();
});

test("the help explains the feature until it is told not to", async ({ page }) => {
  await open(page, { hideFollowHelp: false, theme: "light" });
  const help = page.getByRole("dialog", { name: "Follow a person" });
  await clickToggle(page);
  await expect(help).toBeVisible();
  await expect(help).toHaveCSS("background-color", "rgb(248, 239, 217)");

  // Dismissing it neither leaves fill mode nor turns the feature on.
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect(page.locator("#v1")).toHaveClass(/fd-fill-active/);
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");

  await clickToggle(page);
  await help.getByRole("button", { name: "Got it" }).click();
  await expectOn(page);
  await clickToggle(page);
  await clickToggle(page);
  await help.getByLabel("Don't show me again").check();
  await help.getByRole("button", { name: "Got it" }).click();
  await expectOn(page);
  expect(await page.evaluate(() => window.__store.settings.hideFollowHelp)).toBe(true);

  await clickToggle(page);
  await turnOn(page);
  await expect(help).toHaveCount(0);
});

test("the box is hidden while following unless the setting shows it", async ({ page }) => {
  await open(page, { showFollowBox: false });
  await turnOn(page);
  const { faceX, faceY } = await measure(page);
  await page.mouse.move(faceX - 60, faceY - 60);
  await page.mouse.down();
  await page.mouse.move(faceX + 60, faceY + 80);
  await expect(box(page)).toBeVisible();
  await page.mouse.up();
  await expect(message(page)).toHaveText("Following this person.");
  await expect(box(page)).toBeHidden();
  await page.evaluate(() => window.moveTo({ x: 800 }, 1500));
  await expectCentered(page);
  await expect(box(page)).toBeHidden();

  await page.evaluate(() => window.__changeSettings({ showFollowBox: true }));
  await expect(box(page)).toHaveAttribute("data-state", "following");
  await expect(box(page)).toBeVisible();
});

test("drawing doesn't pan or click, and other clicks reach the page", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.clicks = 0;
    document.getElementById("v1").addEventListener("click", () => window.clicks++);
  });
  await turnOn(page);
  await page.mouse.move(580, 300);
  await page.mouse.down();
  await page.mouse.move(700, 350);
  const preview = await measure(page);
  expect(preview.state).toBe("drawing");
  expect([preview.width, preview.height]).toEqual([120, 50]);
  expect(preview.positionX).toBe(50);
  await page.mouse.up();
  expect(await page.evaluate(() => window.clicks)).toBe(0);
  await page.mouse.click(640, 360);
  expect(await page.evaluate(() => window.clicks)).toBe(1);
});

test("the view keeps the person centered and stops at the picture's edge", async ({ page }) => {
  await open(page);
  await followFace(page);
  for (const x of [860, 420]) {
    await page.evaluate((x) => window.moveTo({ x }, 1500), x);
    await expectCentered(page);
  }
  await page.evaluate(() => window.moveTo({ x: 130 }, 1200));
  await expect.poll(async () => (await measure(page)).positionX).toBeLessThan(1);
  expect(await page.locator("#v1").evaluate((el) => el.style.objectPosition)).toMatch(/ 50%$/);
});

test("the box grows as the person comes closer, at the same zoom", async ({ page }) => {
  await open(page, { zoom: 120 });
  await followFace(page);
  const ratio = async () => {
    const m = await measure(page);
    return m.width / m.faceSize;
  };
  for (const to of [{ x: 760, size: 120 }, { x: 600, size: 45 }]) {
    await page.evaluate((to) => window.moveTo(to, 3000), to);
    await expectCentered(page);
    await expect.poll(ratio).toBeGreaterThan(0.8);
    await expect.poll(ratio).toBeLessThan(1.25);
  }
  expect(await page.locator("#v1").evaluate((el) => el.style.scale)).toBe("1.2");
});

test("a tall box around a whole person keeps its shape", async ({ page }) => {
  await open(page);
  await turnOn(page);
  const { faceX, faceY } = await measure(page);
  await drag(page, faceX - 70, faceY - 80, faceX + 70, faceY + 340);
  await expect(box(page)).toHaveAttribute("data-state", "following");
  await page.evaluate(() => window.moveTo({ x: 760, size: 90 }, 2000));
  await expect.poll(async () => (await measure(page)).width).toBeGreaterThan(185);
  const m = await measure(page);
  expect(m.height / m.width).toBeCloseTo(3, 1);
});

test("a lost person holds the crop and is found again off screen", async ({ page }) => {
  await open(page);
  await followFace(page);
  await page.evaluate(() => window.moveTo({ x: 860 }, 1200));
  await expectCentered(page);
  await page.evaluate(() => (window.scene.visible = false));
  await expect(box(page)).toHaveAttribute("data-state", "searching");
  const held = (await measure(page)).positionX;
  await expect(box(page)).toHaveAttribute("data-state", "lost", { timeout: 10000 });
  await expect(message(page)).toContainText("Person lost");
  expect((await measure(page)).positionX).toBe(held);

  await page.evaluate(() => Object.assign(window.scene, { visible: true, x: 300 }));
  expect((await measure(page)).faceX).toBeLessThan(0);
  await expect(box(page)).toHaveAttribute("data-state", "following");
  await expect.poll(async () => (await measure(page)).faceX).toBeGreaterThan(400);
});

test("turning it off restores dragging, and exiting or replacing the video ends it", async ({
  page,
}) => {
  await open(page);
  await followFace(page);
  await clickToggle(page);
  await expect(box(page)).toBeHidden();
  const before = (await measure(page)).positionX;
  await drag(page, 700, 300, 500, 300);
  expect((await measure(page)).positionX).toBeGreaterThan(before + 5);

  await followFace(page);
  await page.evaluate(() => {
    const video = document.getElementById("v1");
    video.srcObject = video.srcObject.clone();
  });
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(box(page)).toBeHidden();

  await turnOn(page);
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveCount(0);
  await expect(message(page)).toHaveCount(0);
});

test("a box without a face and an unreadable video are explained", async ({ page }) => {
  await open(page);
  await turnOn(page);
  await drag(page, 100, 100, 250, 250);
  await expect(message(page)).toContainText("No face found");
  await expect(box(page)).toBeHidden();

  await clickToggle(page);
  await page.evaluate(() => {
    CanvasRenderingContext2D.prototype.getImageData = () => {
      throw new DOMException("tainted", "SecurityError");
    };
  });
  await clickToggle(page);
  await expect(message(page)).toContainText("can't read this video");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("the view rests while the person moves near the middle", async ({ page }) => {
  await open(page);
  await followFace(page);
  for (const x of [700, 590, 640]) {
    await page.evaluate((x) => window.moveTo({ x }, 700), x);
    await page.waitForTimeout(700);
    expect((await measure(page)).positionX).toBe(50);
  }

  // Further away it centers them once, then rests again.
  await page.evaluate(() => window.moveTo({ x: 790 }, 500));
  await expect
    .poll(async () => Math.abs((await measure(page)).faceX - 640))
    .toBeLessThan(40);
  await page.waitForTimeout(1500);
  const { positionX } = await measure(page);
  await page.evaluate(() => window.moveTo({ x: 750 }, 500));
  await page.waitForTimeout(1000);
  expect((await measure(page)).positionX).toBe(positionX);
});
