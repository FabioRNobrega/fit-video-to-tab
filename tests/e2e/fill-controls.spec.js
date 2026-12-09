// @ts-check
const { test, expect } = require("@playwright/test");
const path = require("path");

// Regression tests for the fill-mode bottom control bar
// (extension/fillControls.js): scrubber, play/pause, mute, playback speed,
// standard repeat, A/B loop, exit, and the hover/idle auto-hide behavior.
// See Specs/20260902151129-fill-mode-control-bar/ and
// Specs/20260903123733-playback-speed-control/.
//
// The fixture video has no decodable source, so duration/currentTime are
// stubbed the same way fill-basic.spec.js and drag.spec.js already stub
// paused/videoWidth/videoHeight — a settable `currentTime` whose setter
// dispatches a real `timeupdate` event, so fillControls.js's actual
// event-driven wiring (not a mock of it) is what's under test.
const FIXTURE = "file://" + path.join(__dirname, "..", "fixtures", "plain.html");

async function stubMedia(page, duration) {
  await page.locator("#v1").evaluate((el, duration) => {
    let currentTime = 0;
    Object.defineProperty(el, "duration", { get: () => duration, configurable: true });
    Object.defineProperty(el, "currentTime", {
      get: () => currentTime,
      set: (value) => {
        currentTime = value;
        el.dispatchEvent(new Event("timeupdate"));
      },
      configurable: true,
    });
    el.dispatchEvent(new Event("loadedmetadata"));
  }, duration);
}

async function enterFill(page) {
  await page.locator("#v1").hover();
  await page.locator('[data-fd-role="fill"]').click();
}

// The bar is hidden (opacity 0, pointer-events: none) until the viewer
// moves the pointer, per FR9 — real .click()s on its buttons must reveal it
// first, the same way a real user's mouse movement would, or the click
// hit-tests through to the video underneath instead.
async function revealBar(page) {
  await page.locator("#v1").dispatchEvent("mousemove");
}

test.beforeEach(async ({ page }) => {
  await page.goto(FIXTURE);
});

test("scrubber reflects duration and seeks the video on drag/click", async ({ page }) => {
  await enterFill(page);
  await stubMedia(page, 120);

  const scrub = page.locator('[data-fd-role="scrub"]');
  await expect(scrub).not.toBeDisabled();
  expect(await scrub.getAttribute("max")).toBe("120");

  await scrub.fill("30"); // Playwright's fill() triggers an input event

  expect(await page.locator("#v1").evaluate((el) => el.currentTime)).toBe(30);
});

test("scrubber tracks currentTime via timeupdate while not being dragged", async ({ page }) => {
  await enterFill(page);
  await stubMedia(page, 100);

  await page.locator("#v1").evaluate((el) => {
    el.currentTime = 42;
  });

  await expect(page.locator('[data-fd-role="scrub"]')).toHaveValue("42");
});

test("elapsed time and duration are shown in the control bar", async ({ page }) => {
  await enterFill(page);

  const elapsed = page.locator('[data-fd-role="time-elapsed"]');
  const duration = page.locator('[data-fd-role="time-duration"]');
  await expect(elapsed).toHaveText("0:00");
  await expect(duration).toBeHidden(); // unknown until metadata loads

  await stubMedia(page, 3725);
  await expect(duration).toBeVisible();
  await expect(duration).toHaveText("1:02:05");

  await page.locator("#v1").evaluate((el) => (el.currentTime = 65.9));
  await expect(elapsed).toHaveText("1:05");

  await page.locator('[data-fd-role="scrub"]').fill("3600");
  await expect(elapsed).toHaveText("1:00:00");
});

test("Set point A / Set point B are disabled until duration is known", async ({ page }) => {
  await enterFill(page);

  await expect(page.locator('[data-fd-role="marker-a"]')).toBeDisabled();
  await expect(page.locator('[data-fd-role="marker-b"]')).toBeDisabled();
  await expect(page.locator('[data-fd-role="skip-back"]')).toBeDisabled();
  await expect(page.locator('[data-fd-role="skip-forward"]')).toBeDisabled();

  await stubMedia(page, 60);

  await expect(page.locator('[data-fd-role="marker-a"]')).toBeEnabled();
  await expect(page.locator('[data-fd-role="marker-b"]')).toBeEnabled();
  await expect(page.locator('[data-fd-role="skip-back"]')).toBeEnabled();
  await expect(page.locator('[data-fd-role="skip-forward"]')).toBeEnabled();
});

test("skip buttons seek by 10 seconds and clamp to the known range", async ({ page }) => {
  await enterFill(page);
  await stubMedia(page, 60);
  await revealBar(page);

  const video = page.locator("#v1");
  const skipBack = page.locator('[data-fd-role="skip-back"]');
  const skipForward = page.locator('[data-fd-role="skip-forward"]');

  await video.evaluate((el) => (el.currentTime = 25));
  await skipBack.click();
  expect(await video.evaluate((el) => el.currentTime)).toBe(15);

  await video.evaluate((el) => (el.currentTime = 5));
  await skipBack.click();
  expect(await video.evaluate((el) => el.currentTime)).toBe(0);

  await video.evaluate((el) => (el.currentTime = 40));
  await skipForward.click();
  expect(await video.evaluate((el) => el.currentTime)).toBe(50);

  await video.evaluate((el) => (el.currentTime = 55));
  await skipForward.click();
  expect(await video.evaluate((el) => el.currentTime)).toBe(60);
});

test("A-B loop enables only once both markers are set with A < B, and clear resets it", async ({
  page,
}) => {
  await enterFill(page);
  await stubMedia(page, 60);
  await revealBar(page);
  const video = page.locator("#v1");
  const markerA = page.locator('[data-fd-role="marker-a"]');
  const markerB = page.locator('[data-fd-role="marker-b"]');
  const abLoop = page.locator('[data-fd-role="ab-loop"]');
  const clearLoop = page.locator('[data-fd-role="clear-loop"]');
  const markerAIndicator = page.locator('[data-fd-role="marker-a-indicator"]');
  const markerBIndicator = page.locator('[data-fd-role="marker-b-indicator"]');

  await expect(abLoop).toBeDisabled();
  await expect(clearLoop).toBeDisabled();
  await expect(markerAIndicator).toBeHidden();
  await expect(markerBIndicator).toBeHidden();

  await video.evaluate((el) => (el.currentTime = 10));
  await markerA.click();
  await expect(abLoop).toBeDisabled(); // only A set
  await expect(markerAIndicator).toBeVisible();
  expect(
    parseFloat(await markerAIndicator.evaluate((el) => el.style.left))
  ).toBeCloseTo((10 / 60) * 100, 1);

  await video.evaluate((el) => (el.currentTime = 20));
  await markerB.click();
  await expect(abLoop).toBeEnabled();
  await expect(clearLoop).toBeEnabled();
  await expect(markerBIndicator).toBeVisible();
  expect(
    parseFloat(await markerBIndicator.evaluate((el) => el.style.left))
  ).toBeCloseTo((20 / 60) * 100, 1);

  await clearLoop.click();
  await expect(abLoop).toBeDisabled();
  await expect(clearLoop).toBeDisabled();
  await expect(markerAIndicator).toBeHidden();
  await expect(markerBIndicator).toBeHidden();
});

test("A-B loop seeks back to A once playback passes B", async ({ page }) => {
  await enterFill(page);
  await stubMedia(page, 60);
  await revealBar(page);
  const video = page.locator("#v1");

  await video.evaluate((el) => (el.currentTime = 5));
  await page.locator('[data-fd-role="marker-a"]').click();
  await video.evaluate((el) => (el.currentTime = 15));
  await page.locator('[data-fd-role="marker-b"]').click();
  await page.locator('[data-fd-role="ab-loop"]').click();

  await video.evaluate((el) => (el.currentTime = 15));
  expect(await video.evaluate((el) => el.currentTime)).toBe(5);
});

test("standard repeat and A-B loop are mutually exclusive", async ({ page }) => {
  await enterFill(page);
  await stubMedia(page, 60);
  await revealBar(page);
  const video = page.locator("#v1");
  const repeat = page.locator('[data-fd-role="repeat"]');
  const abLoop = page.locator('[data-fd-role="ab-loop"]');

  await video.evaluate((el) => (el.currentTime = 5));
  await page.locator('[data-fd-role="marker-a"]').click();
  await video.evaluate((el) => (el.currentTime = 15));
  await page.locator('[data-fd-role="marker-b"]').click();

  await repeat.click();
  expect(await video.evaluate((el) => el.loop)).toBe(true);
  await expect(repeat).toHaveClass(/is-active/);

  await abLoop.click();
  expect(await video.evaluate((el) => el.loop)).toBe(false);
  await expect(repeat).not.toHaveClass(/is-active/);
  await expect(abLoop).toHaveClass(/is-active/);

  await repeat.click();
  expect(await video.evaluate((el) => el.loop)).toBe(true);
  await expect(abLoop).not.toHaveClass(/is-active/);
});

test("markers and loop mode reset when fill mode is exited and re-entered", async ({ page }) => {
  const fillBtn = page.locator('[data-fd-role="fill"]');
  await enterFill(page);
  await stubMedia(page, 60);
  await revealBar(page);
  const video = page.locator("#v1");

  await video.evaluate((el) => (el.currentTime = 5));
  await page.locator('[data-fd-role="marker-a"]').click();
  await video.evaluate((el) => (el.currentTime = 15));
  await page.locator('[data-fd-role="marker-b"]').click();
  await page.locator('[data-fd-role="repeat"]').click();

  await page.keyboard.press("Escape"); // exit — fillBtn is hidden while filled
  await video.hover();
  await fillBtn.click(); // re-enter same video
  await stubMedia(page, 60);

  expect(await video.evaluate((el) => el.loop)).toBe(false);
  await expect(page.locator('[data-fd-role="ab-loop"]')).toBeDisabled();
  await expect(page.locator('[data-fd-role="clear-loop"]')).toBeDisabled();
  await expect(page.locator('[data-fd-role="repeat"]')).not.toHaveClass(/is-active/);
});

test("control bar fades in on movement and fades out after idling", async ({ page }) => {
  await page.clock.install();
  await enterFill(page);

  const bar = page.locator(".fd-controls");
  const rail = page.locator('[data-fd-role="saturation-rail"]');
  await expect(bar).not.toHaveClass(/is-visible/);
  await expect(rail).not.toHaveClass(/is-visible/);

  await page.locator("#v1").dispatchEvent("mousemove");
  await expect(bar).toHaveClass(/is-visible/);
  await expect(rail).toHaveClass(/is-visible/);

  await page.clock.fastForward(2500);
  await expect(bar).not.toHaveClass(/is-visible/);
  await expect(rail).not.toHaveClass(/is-visible/);
});

test("control bar stays visible while a still pointer clicks its buttons, then hides after leaving", async ({
  page,
}) => {
  await page.clock.install();
  await enterFill(page);
  await stubMedia(page, 60);

  const bar = page.locator(".fd-controls");
  await page.locator("#v1").dispatchEvent("mousemove");
  await page.locator('[data-fd-role="skip-forward"]').hover();

  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await page.clock.fastForward(2500);
    await expect(bar).toHaveClass(/is-visible/);
  }

  await page.mouse.move(300, 200);
  await page.clock.fastForward(2500);
  await expect(bar).not.toHaveClass(/is-visible/);
});

test("control bar stays visible through an active scrubber drag, even past the idle delay", async ({
  page,
}) => {
  await page.clock.install();
  await enterFill(page);
  await stubMedia(page, 60);

  const bar = page.locator(".fd-controls");
  const scrub = page.locator('[data-fd-role="scrub"]');

  await scrub.dispatchEvent("pointerdown");
  await expect(bar).toHaveClass(/is-visible/);

  await page.clock.fastForward(2500);
  await expect(bar).toHaveClass(/is-visible/); // still dragging, must not hide

  await scrub.dispatchEvent("pointerup");
  await page.clock.fastForward(2500);
  await expect(bar).not.toHaveClass(/is-visible/);
});

test("dragging the scrubber does not move the filled video's object-position (no drag.js interference)", async ({
  page,
}) => {
  await enterFill(page);
  await stubMedia(page, 60);
  const video = page.locator("#v1");
  const scrub = page.locator('[data-fd-role="scrub"]');

  await scrub.dispatchEvent("pointerdown", { clientX: 100 });
  await scrub.fill("30");
  await scrub.dispatchEvent("pointerup", { clientX: 100 });

  const objectPosition = await video.evaluate((el) => el.style.objectPosition);
  expect(objectPosition).toBe("");
});

test("speed select has the expected presets and starts at 1x", async ({ page }) => {
  await enterFill(page);

  const speed = page.locator('[data-fd-role="speed"]');
  const options = await speed.locator("option").evaluateAll((els) =>
    els.map((el) => ({ value: el.getAttribute("value"), label: el.textContent }))
  );
  expect(options).toEqual([
    { value: "0.25", label: "0.25x" },
    { value: "0.5", label: "0.5x" },
    { value: "0.7", label: "0.7x" },
    { value: "0.8", label: "0.8x" },
    { value: "0.9", label: "0.9x" },
    { value: "1", label: "1x" },
    { value: "1.1", label: "1.1x" },
    { value: "1.2", label: "1.2x" },
    { value: "1.3", label: "1.3x" },
    { value: "1.5", label: "1.5x" },
    { value: "2", label: "2x" },
  ]);
  await expect(speed).toHaveValue("1");
  expect(
    await page.locator(".fd-controls-row > [data-fd-role]").evaluateAll((els) =>
      els.map((el) => ({
        role: el.getAttribute("data-fd-role"),
        label: el.getAttribute("aria-label"),
      }))
    )
  ).toEqual([
    { role: "play-pause", label: "Play" },
    { role: "mute", label: "Mute" },
    { role: "speed", label: "Playback speed" },
    { role: "skip-back", label: "Back 10 seconds" },
    { role: "skip-forward", label: "Forward 10 seconds" },
    { role: "repeat", label: "Repeat current video" },
    { role: "marker-a", label: "Set point A" },
    { role: "marker-b", label: "Set point B" },
    { role: "ab-loop", label: "Loop between A and B" },
    { role: "clear-loop", label: "Clear loop points" },
    { role: "captions", label: "Captions" },
    { role: "caption-language", label: "Spoken language" },
    { role: "follow-area", label: "Follow Area" },
    { role: "time-elapsed", label: null },
    { role: "time-duration", label: null },
    { role: "exit", label: "Exit fill mode" },
  ]);
  expect(await page.locator("#v1").evaluate((el) => el.playbackRate)).toBe(1);
});

test("saturation rail starts at 100 percent and updates the video filter live", async ({
  page,
}) => {
  await enterFill(page);

  const saturation = page.locator('[data-fd-role="saturation"]');
  const reset = page.locator('[data-fd-role="saturation-reset"]');
  const value = page.locator('[data-fd-role="saturation-value"]');
  const video = page.locator("#v1");

  await expect(page.locator('[data-fd-role="saturation-rail"]')).toHaveCount(1);
  await expect(reset).toHaveAttribute("aria-label", "Reset saturation");
  await expect(saturation).toHaveAttribute("type", "range");
  await expect(saturation).toHaveAttribute("min", "0");
  await expect(saturation).toHaveAttribute("max", "300");
  await expect(saturation).toHaveValue("100");
  await expect(value).toHaveText("100%");
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(100%)");

  await saturation.evaluate((el) => {
    el.value = "150";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await expect(value).toHaveText("150%");
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(150%)");

  await video.dispatchEvent("mousemove");
  await reset.click();

  await expect(saturation).toHaveValue("100");
  await expect(value).toHaveText("100%");
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(100%)");
});

test("brightness rail adjusts and resets without changing saturation", async ({ page }) => {
  await enterFill(page);
  await revealBar(page);
  const video = page.locator("#v1");
  const brightness = page.locator('[data-fd-role="brightness"]');

  await expect(page.locator('[data-fd-role="brightness-rail"]')).toHaveClass(/is-visible/);
  await expect(brightness).toHaveAttribute("max", "200");
  await page.locator('[data-fd-role="saturation"]').fill("150");
  await brightness.fill("80");
  await expect(page.locator('[data-fd-role="brightness-value"]')).toHaveText("80%");
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(150%) brightness(80%)");

  await page.locator('[data-fd-role="brightness-reset"]').click();
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(150%)");
});

test("re-filling resets saturation and detach removes the rail and filter", async ({
  page,
}) => {
  const fillBtn = page.locator('[data-fd-role="fill"]');
  await enterFill(page);

  await page.locator('[data-fd-role="saturation"]').evaluate((el) => {
    el.value = "180";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(await page.locator("#v1").evaluate((el) => el.style.filter)).toBe(
    "saturate(180%)"
  );

  await page.keyboard.press("Escape");
  await expect(page.locator('[data-fd-role="saturation-rail"]')).toHaveCount(0);
  expect(await page.locator("#v1").evaluate((el) => el.style.filter)).toBe("");

  await page.locator("#v1").hover();
  await fillBtn.click();

  await expect(page.locator('[data-fd-role="saturation"]')).toHaveValue("100");
  await expect(page.locator('[data-fd-role="saturation-value"]')).toHaveText("100%");
  expect(await page.locator("#v1").evaluate((el) => el.style.filter)).toBe(
    "saturate(100%)"
  );
});

test("selecting a preset sets video.playbackRate", async ({ page }) => {
  await enterFill(page);
  await revealBar(page);

  await page.locator('[data-fd-role="speed"]').selectOption("1.5");

  expect(await page.locator("#v1").evaluate((el) => el.playbackRate)).toBe(1.5);
});

test("external ratechange syncs the speed select", async ({ page }) => {
  await enterFill(page);

  await page.locator("#v1").evaluate((el) => {
    el.playbackRate = 2;
    el.dispatchEvent(new Event("ratechange"));
  });

  await expect(page.locator('[data-fd-role="speed"]')).toHaveValue("2");
});

test("re-filling the same video resets playback speed to 1x", async ({ page }) => {
  const fillBtn = page.locator('[data-fd-role="fill"]');
  await enterFill(page);
  await revealBar(page);
  await page.locator('[data-fd-role="speed"]').selectOption("2");

  await page.keyboard.press("Escape"); // exit — fillBtn is hidden while filled
  await page.locator("#v1").hover();
  await fillBtn.click(); // re-enter same video

  await expect(page.locator('[data-fd-role="speed"]')).toHaveValue("1");
  expect(await page.locator("#v1").evaluate((el) => el.playbackRate)).toBe(1);
});

test("detaching controls removes the ratechange listener without error", async ({ page }) => {
  await enterFill(page);
  const video = page.locator("#v1");

  await page.keyboard.press("Escape"); // exit fill — tears down the bar

  await video.evaluate((el) => {
    el.playbackRate = 2;
    el.dispatchEvent(new Event("ratechange")); // must not throw once detached
  });

  await expect(page.locator('[data-fd-role="speed"]')).toHaveCount(0);
});

test("the zoom bar sits at the top, scales the video and resets on its own", async ({ page }) => {
  const video = page.locator("#v1");
  const before = await video.getAttribute("style");
  await enterFill(page);
  await revealBar(page);
  const rail = page.locator('[data-fd-role="zoom-rail"]');
  const zoom = page.locator('[data-fd-role="zoom"]');
  const viewport = page.viewportSize();

  await expect(rail).toHaveClass(/is-visible/);
  const box = await rail.boundingBox();
  expect(box.x + box.width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(box.y).toBeLessThan(20);
  expect(box.width).toBeGreaterThan(box.height);
  await expect(zoom).toHaveAttribute("min", "100");
  await expect(zoom).toHaveAttribute("max", "300");
  expect(await video.evaluate((el) => el.style.scale)).toBe("");

  await page.locator('[data-fd-role="saturation"]').fill("150");
  await zoom.fill("200");
  await expect(page.locator('[data-fd-role="zoom-value"]')).toHaveText("200%");
  expect((await video.boundingBox()).width).toBeCloseTo(viewport.width * 2, 0);

  await page.locator('[data-fd-role="zoom-reset"]').click();
  expect((await video.boundingBox()).width).toBeCloseTo(viewport.width, 0);
  expect(await video.evaluate((el) => el.style.scale)).toBe("");
  expect(await video.evaluate((el) => el.style.filter)).toBe("saturate(150%)");

  await zoom.fill("200");
  await page.keyboard.press("Escape");
  await expect(rail).toHaveCount(0);
  expect((await video.getAttribute("style")) || "").toBe(before || "");
});
