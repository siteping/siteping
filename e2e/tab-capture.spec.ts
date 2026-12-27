import { expect, type Page, test } from "@playwright/test";

// `screenshotEngine: { engine: "tabcapture" }`: the picture of the shared tab. Chromium
// only: its flags answer the browser's share prompt, which no other engine can
// automate. The page is served with the code-split ESM build, except where the
// fallback to `html2canvas` needs html2canvas-pro, embedded in the IIFE only.

test.use({
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--auto-accept-this-tab-capture"] },
});
test.skip(({ browserName }) => browserName !== "chromium", "the share prompt can only be automated in Chromium");

const API = "http://localhost:3999/api/siteping";
/** The annotated rect, and the blue block under it. */
const TARGET = { x: 300, y: 200, width: 300, height: 120 };

/**
 * Paints the page in known colors: green, a blue target, and a red element
 * that must not show when `masked`. Through the CSSOM: the CSP page allows no
 * inline style. The spinner keeps frames coming: a headless tab that doesn't
 * change delivers none.
 */
async function paintPage(page: Page, { masked = false } = {}): Promise<void> {
  await page.evaluate(
    ({ target, masked }) => {
      const block = (parent: Element, color: string, [left, top, width, height]: number[]) => {
        const element = document.createElement("div");
        const px = { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
        Object.assign(element.style, { position: "fixed", background: color, ...px });
        parent.append(element);
        return element;
      };
      const stage = block(document.body, "rgb(0, 200, 0)", [0, 0, 1280, 720]);
      block(stage, "rgb(0, 0, 220)", [target.x, target.y, target.width, target.height]);
      const spinner = block(stage, "black", [4, 4, 9, 9]);
      spinner.animate([{ rotate: "0deg" }, { rotate: "360deg" }], {
        duration: 1000,
        iterations: Number.POSITIVE_INFINITY,
      });
      if (masked) {
        const secret = block(stage, "rgb(255, 0, 0)", [500, 180, 200, 60]);
        secret.id = "secret";
        secret.style.transition = "opacity 5s";
        secret.setAttribute("data-siteping-ignore", "true");
        // Outside its parent's box, and visible whatever the parent says.
        block(secret, "rgb(255, 0, 0)", [320, 270, 60, 40]).style.visibility = "visible";
      }
    },
    { target: TARGET, masked },
  );
}

/** Answers the prompt like a visitor who refuses, or who shares a window. */
async function answerPrompt(page: Page, answer: "refuse" | "window"): Promise<void> {
  await page.addInitScript((answer) => {
    const share = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      if (answer === "refuse") throw new DOMException("Permission denied", "NotAllowedError");
      const stream = await share(options);
      for (const track of stream.getVideoTracks()) {
        const settings = track.getSettings();
        track.getSettings = () => ({ ...settings, displaySurface: "window" });
      }
      return stream;
    };
  }, answer);
}

/** Sends the `nth` feedback of the page, and returns it as stored. */
async function annotate(page: Page, project: string, nth = 1) {
  await page.locator(".sp-fab").click();
  await page.locator('[data-item-id="annotate"]').click();
  await page.mouse.move(TARGET.x, TARGET.y);
  await page.mouse.down();
  await page.mouse.move(TARGET.x + TARGET.width, TARGET.y + TARGET.height, { steps: 5 });
  await page.mouse.up();
  const popup = page.locator('[role="dialog"][data-siteping-ignore]');
  await popup.locator("button[data-type='bug']").click();
  await popup.locator("textarea").fill("Tab capture");
  await popup.getByRole("button", { name: "Send" }).click();
  if (nth === 1) {
    await page.locator(".sp-input").first().fill("Test User");
    await page.locator(".sp-input").nth(1).fill("test@example.com");
    await page.locator(".sp-btn-primary").click();
  }
  await expect(popup).toBeHidden({ timeout: 20_000 });

  const res = await page.request.get(`${API}?projectName=${project}`);
  const { feedbacks } = await res.json();
  expect(feedbacks).toHaveLength(nth);
  return feedbacks[0]; // the latest first
}

/** The image's size, and its color at points of it, in pixels. */
async function readImage(page: Page, dataUrl: string, points: Record<string, [number, number]>) {
  // Decoded in a blank page: the site's own policy may refuse `data:` images.
  const blank = await page.context().newPage();
  const read = await blank.evaluate(
    async ({ dataUrl, points }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const color = ([x, y]: [number, number]) => {
        const [r = 0, g = 0, b = 0] = ctx.getImageData(x, y, 1, 1).data;
        // Wide thresholds: the video the frame comes from shifts colors a little.
        const named = {
          red: r > 150 && g < 90 && b < 90,
          green: g > 130 && r < 90 && b < 90,
          blue: b > 130 && r < 90 && g < 90,
        };
        return Object.entries(named).find(([, matches]) => matches)?.[0] ?? `rgb(${r}, ${g}, ${b})`;
      };
      return {
        size: { width: canvas.width, height: canvas.height },
        colors: Object.fromEntries(Object.entries(points).map(([name, point]) => [name, color(point)])),
      };
    },
    { dataUrl, points },
  );
  await blank.close();
  return read;
}

/** The image, and the place of the target in it: 60% of the target's size is added on each side. */
const PICTURE = { width: 660, height: 264 };
const INSET = { x: 180, y: 72 };

/** Points of the image. Off by a few pixels, those next to the target's edges would have the other color. */
const BLUE: Record<string, [number, number]> = {
  topLeft: [INSET.x + 3, INSET.y + 3],
  topRight: [INSET.x + 296, INSET.y + 3],
  bottomLeft: [INSET.x + 3, INSET.y + 116],
  bottomRight: [INSET.x + 296, INSET.y + 116],
  center: [INSET.x + 150, INSET.y + 60],
  // Where a masked element of `paintPage` covers the target.
  secret: [INSET.x + 250, INSET.y + 20],
};
const GREEN: Record<string, [number, number]> = {
  corner: [3, 3],
  oppositeCorner: [656, 260],
  aboveTarget: [INSET.x + 3, INSET.y - 4],
  leftOfTarget: [INSET.x - 4, INSET.y + 3],
  belowTarget: [INSET.x + 296, INSET.y + 123],
  rightOfTarget: [INSET.x + 303, INSET.y + 116],
  // Where the masked element sticks out of the target.
  secretBeside: [INSET.x + 350, INSET.y + 20],
};
const COLORS = {
  ...Object.fromEntries(Object.keys(BLUE).map((name) => [name, "blue"])),
  ...Object.fromEntries(Object.keys(GREEN).map((name) => [name, "green"])),
};

/** The image is the annotated area with the page around it, the region says where the area is, and `engine` took it. */
async function expectTargetInContext(page: Page, feedback: Record<string, any>, engine = "tabcapture"): Promise<void> {
  expect(feedback.screenshotEngine).toBe(engine);
  const { size, colors } = await readImage(page, feedback.screenshotDataUrl, { ...BLUE, ...GREEN });
  expect(size).toEqual(PICTURE);
  expect(colors).toEqual(COLORS);
  const { xPct, yPct, wPct, hPct } = feedback.screenshotRegion;
  expect(xPct).toBeCloseTo(INSET.x / PICTURE.width, 2);
  expect(yPct).toBeCloseTo(INSET.y / PICTURE.height, 2);
  expect(wPct).toBeCloseTo(TARGET.width / PICTURE.width, 2);
  expect(hPct).toBeCloseTo(TARGET.height / PICTURE.height, 2);
}

async function open(page: Page, project: string, query: string): Promise<void> {
  await page.request.get(`http://localhost:3999/api/reset?projectName=${project}`);
  await page.goto(`http://localhost:3999${query}&project=${project}`);
  await expect(page.locator(".sp-fab")).toBeVisible();
}

test("pictures the area around the annotation without the widget or the masked elements", async ({ page }) => {
  const project = "e2e-tab-capture";
  await open(page, project, "/?screenshot=tabcapture");
  await paintPage(page, { masked: true });
  await expectTargetInContext(page, await annotate(page, project));
  // Shown again at once: its 5 s transition would still be running.
  expect(await page.locator("#secret").evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
});

test("works on a page with a strict Content Security Policy", async ({ page }) => {
  const project = "e2e-tab-capture-csp";
  await open(page, project, "/embed?csp=1&test=1&forceShow=1&screenshot=tabcapture");
  await paintPage(page);
  await expectTargetInContext(page, await annotate(page, project));
  expect(await page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations)).toEqual([]);
});

test("falls back to the next engine when the visitor refuses", async ({ page }) => {
  const project = "e2e-tab-capture-refused";
  await answerPrompt(page, "refuse");
  await open(page, project, "/?script=1&screenshot=tabcapture,html2canvas");
  await paintPage(page);
  // The same area, whichever engine takes it.
  await expectTargetInContext(page, await annotate(page, project), "html2canvas");
});

test("sends the feedback without an image when the only engine is refused", async ({ page }) => {
  const project = "e2e-tab-capture-only-refused";
  await answerPrompt(page, "refuse");
  await open(page, project, "/?screenshot=tabcapture");
  const { screenshotDataUrl } = await annotate(page, project);
  expect(screenshotDataUrl ?? null).toBeNull();
});

test("a shared window gives no image: the area can't be found in it", async ({ page }) => {
  const project = "e2e-tab-capture-window";
  await answerPrompt(page, "window");
  await open(page, project, "/?screenshot=tabcapture");
  await paintPage(page);
  const { screenshotDataUrl } = await annotate(page, project);
  expect(screenshotDataUrl ?? null).toBeNull();
});

/** Counts the prompts, and hands out the stream of the last one. */
async function watchPrompts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { prompts: 0, stream: null as MediaStream | null };
    Object.assign(window, { __shared: seen });
    const share = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      seen.prompts++;
      seen.stream = await share(options);
      return seen.stream;
    };
  });
}
const sharing = (page: Page) =>
  page.evaluate(() => {
    const { prompts, stream } = (window as any).__shared as { prompts: number; stream: MediaStream };
    return { prompts, live: stream.getTracks().some((track) => track.readyState === "live") };
  });

test("asks once for several annotations with `keepSharing`", async ({ page }) => {
  const project = "e2e-tab-capture-keep";
  await watchPrompts(page);
  await open(page, project, "/?screenshot=tabcapture&keepSharing=1");
  await paintPage(page, { masked: true });
  await expectTargetInContext(page, await annotate(page, project));
  expect(await sharing(page)).toEqual({ prompts: 1, live: true });

  // Nothing moves on the page anymore: the kept stream has to deliver all the same.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) animation.cancel();
  });
  await expectTargetInContext(page, await annotate(page, project, 2));
  expect(await sharing(page)).toEqual({ prompts: 1, live: true });

  // The visitor stops sharing: the next annotation asks again.
  await page.evaluate(() => {
    for (const track of (window as any).__shared.stream.getTracks()) track.stop();
  });
  await expectTargetInContext(page, await annotate(page, project, 3));
  expect(await sharing(page)).toEqual({ prompts: 2, live: true });
});

test("asks on each annotation without `keepSharing`", async ({ page }) => {
  const project = "e2e-tab-capture-ask";
  await watchPrompts(page);
  await open(page, project, "/?screenshot=tabcapture");
  await paintPage(page);
  await annotate(page, project);
  expect(await sharing(page)).toEqual({ prompts: 1, live: false });
  await expectTargetInContext(page, await annotate(page, project, 2));
  expect(await sharing(page)).toEqual({ prompts: 2, live: false });
});

test("sends the image of a custom engine", async ({ page }) => {
  const project = "e2e-custom-engine";
  await page.addInitScript(() => {
    // The page sets SitePing up inline: put the engine in its configuration.
    let api: { initSiteping: (config: object) => unknown };
    Object.defineProperty(window, "SitePing", {
      configurable: true,
      get: () => api,
      set: (loaded: typeof api) => {
        const onScreenshot = async ({ rect }: { rect: DOMRect }) => {
          const canvas = document.createElement("canvas");
          canvas.width = rect.width;
          canvas.height = rect.height;
          return {
            dataUrl: canvas.toDataURL("image/png"),
            region: { xPct: 0, yPct: 0, wPct: 1, hPct: 1 },
            engine: "mine",
          };
        };
        const engines = { enableScreenshot: true, screenshotEngine: [{ onScreenshot }] };
        api = { ...loaded, initSiteping: (config) => loaded.initSiteping({ ...config, ...engines }) };
      },
    });
  });
  await open(page, project, "/?script=1");
  const { screenshotDataUrl, screenshotRegion, screenshotEngine } = await annotate(page, project);
  expect(screenshotDataUrl).toMatch(/^data:image\/png;base64,/);
  const { size } = await readImage(page, screenshotDataUrl, {});
  expect(size).toEqual({ width: TARGET.width, height: TARGET.height });
  expect(screenshotRegion).toEqual({ xPct: 0, yPct: 0, wPct: 1, hPct: 1 });
  expect(screenshotEngine).toBe("mine");
});
