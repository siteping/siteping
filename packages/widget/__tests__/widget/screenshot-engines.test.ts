// @vitest-environment jsdom

import type { CustomScreenshotEngine, ScreenshotEngine } from "@siteping/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isolateFromHost } from "../../src/host-isolation.js";

const mocks = vi.hoisted(() => ({
  captureTab: vi.fn(),
  render: vi.fn(),
  createRender: vi.fn(),
  createTab: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("@siteping/screenshot-tabcapture", () => ({
  createTabCaptureEngine: mocks.createTab,
}));
vi.mock("@siteping/screenshot-html2canvas", () => ({
  createHtml2CanvasEngine: mocks.createRender,
}));

const { disposeScreenshotEngines, preloadScreenshotEngines, resolveScreenshotEngines, takeScreenshot } = await import(
  "../../src/screenshot-engines.js"
);

const TABCAPTURE = { engine: "tabcapture" } as const;
const HTML2CANVAS = { engine: "html2canvas" } as const;
const TAB = { dataUrl: "data:image/jpeg;base64,TAB", region: null, engine: "tabcapture" };
const RENDERED = {
  dataUrl: "data:image/jpeg;base64,DOM",
  region: { xPct: 0, yPct: 0, wPct: 1, hPct: 1 },
  engine: "html2canvas",
};
const rect = new DOMRect(10, 20, 30, 40);
const context = { rect, ignoreElement: expect.any(Function), isWidgetElement: expect.any(Function) };

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.captureTab.mockReset().mockResolvedValue(TAB);
  mocks.dispose.mockReset();
  mocks.createTab.mockReset().mockReturnValue({ onScreenshot: mocks.captureTab, dispose: mocks.dispose });
  mocks.render.mockReset().mockResolvedValue(RENDERED);
  mocks.createRender.mockReset().mockReturnValue({ onScreenshot: mocks.render });
});
afterEach(() => warn.mockRestore());

describe("resolveScreenshotEngines", () => {
  it("is off without enableScreenshot, whatever the engines", () => {
    expect(resolveScreenshotEngines(undefined, undefined)).toEqual([]);
    expect(resolveScreenshotEngines(false, [TABCAPTURE, HTML2CANVAS])).toEqual([]);
  });

  it("defaults to `html2canvas`, and takes an empty list at its word", () => {
    expect(resolveScreenshotEngines(true, undefined)).toEqual([HTML2CANVAS]);
    expect(resolveScreenshotEngines(true, [])).toEqual([]);
  });

  it("keeps the order and the options", () => {
    const custom = { onScreenshot: () => null };
    const tuned = { engine: "html2canvas", options: { maxWidth: 800 } } as const;
    expect(resolveScreenshotEngines(true, [TABCAPTURE, custom, tuned])).toEqual([TABCAPTURE, custom, tuned]);
  });

  it("takes a lone engine", () => {
    expect(resolveScreenshotEngines(true, HTML2CANVAS)).toEqual([HTML2CANVAS]);
    const custom = { onScreenshot: () => null };
    expect(resolveScreenshotEngines(true, custom)).toEqual([custom]);
  });

  it("skips invalid entries with a warning, a name alone included", () => {
    const engines = [
      "html2canvas",
      { engine: "toString" },
      { engine: "capture:tab" },
      null,
      {},
      { onScreenshot: "no" },
      HTML2CANVAS,
    ];
    expect(resolveScreenshotEngines(true, engines as unknown as ScreenshotEngine[])).toEqual([HTML2CANVAS]);
    expect(warn).toHaveBeenCalledTimes(6);
    expect(warn.mock.calls[0]?.[1]).toBe("html2canvas");
  });
});

describe("takeScreenshot", () => {
  it("takes nothing without an engine", async () => {
    expect(await takeScreenshot(rect, [])).toBeNull();
    expect(mocks.captureTab).not.toHaveBeenCalled();
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("stops at the first engine that works", async () => {
    expect(await takeScreenshot(rect, [TABCAPTURE, HTML2CANVAS])).toEqual(TAB);
    expect(mocks.captureTab).toHaveBeenCalledExactlyOnceWith(context);
    expect(mocks.render).not.toHaveBeenCalled();

    mocks.captureTab.mockClear();
    expect(await takeScreenshot(rect, [HTML2CANVAS, TABCAPTURE])).toEqual(RENDERED);
    expect(mocks.captureTab).not.toHaveBeenCalled();
  });

  it("goes on when the browser can't capture a tab, without a warning", async () => {
    mocks.captureTab.mockReturnValue(null);
    expect(await takeScreenshot(rect, [TABCAPTURE, HTML2CANVAS])).toEqual(RENDERED);
    expect(warn).not.toHaveBeenCalled();
  });

  it("goes on when the visitor refuses", async () => {
    mocks.captureTab.mockRejectedValue(new DOMException("Permission denied", "NotAllowedError"));
    expect(await takeScreenshot(rect, [TABCAPTURE, HTML2CANVAS])).toEqual(RENDERED);
  });

  it("goes on when the rendering gives nothing", async () => {
    mocks.render.mockResolvedValue(null);
    expect(await takeScreenshot(rect, [HTML2CANVAS, TABCAPTURE])).toEqual(TAB);
  });

  it("hands the engine its options", async () => {
    await takeScreenshot(rect, [{ engine: "html2canvas", options: { maxWidth: 800 } }]);
    expect(mocks.createRender).toHaveBeenCalledExactlyOnceWith({ maxWidth: 800 });
  });

  it("resolves null, and never rejects, when every engine fails", async () => {
    mocks.captureTab.mockRejectedValue(new Error("no frame"));
    mocks.render.mockRejectedValue(new Error("no canvas"));
    expect(await takeScreenshot(rect, [TABCAPTURE, HTML2CANVAS])).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("reaches the tab capture synchronously once preloaded: the prompt needs the click", async () => {
    vi.resetModules();
    const fresh = await import("../../src/screenshot-engines.js");
    fresh.preloadScreenshotEngines([HTML2CANVAS, TABCAPTURE]);
    await vi.dynamicImportSettled();

    const taken = fresh.takeScreenshot(rect, [TABCAPTURE]);
    expect(mocks.captureTab).toHaveBeenCalledOnce();
    await taken;
  });

  it("captures without a preload too", async () => {
    vi.resetModules();
    const fresh = await import("../../src/screenshot-engines.js");
    fresh.preloadScreenshotEngines([HTML2CANVAS]);
    expect(await fresh.takeScreenshot(rect, [TABCAPTURE])).toEqual(TAB);
  });
});

describe("disposeScreenshotEngines", () => {
  const KEEP = { engine: "tabcapture", options: { keepSharing: true } } as const;

  it("ends what the engine kept since the first image, which the next ones reused", async () => {
    const engines = resolveScreenshotEngines(true, KEEP);
    await takeScreenshot(rect, engines);
    await takeScreenshot(rect, engines);
    expect(mocks.createTab).toHaveBeenCalledExactlyOnceWith({ keepSharing: true });
    expect(mocks.dispose).not.toHaveBeenCalled();
    disposeScreenshotEngines(engines);
    expect(mocks.dispose).toHaveBeenCalledOnce();
  });

  it("leaves another widget with the same configuration alone", async () => {
    const [first, second] = [resolveScreenshotEngines(true, KEEP), resolveScreenshotEngines(true, KEEP)];
    await takeScreenshot(rect, first);
    disposeScreenshotEngines(second);
    expect(mocks.dispose).not.toHaveBeenCalled();
  });

  it("opens no prompt afterwards for an image already being taken", async () => {
    const engines = resolveScreenshotEngines(true, [HTML2CANVAS, KEEP]);
    mocks.render.mockImplementation(async () => {
      disposeScreenshotEngines(engines);
      return null;
    });
    expect(await takeScreenshot(rect, engines)).toBeNull();

    vi.resetModules();
    const fresh = await import("../../src/screenshot-engines.js");
    const loading = fresh.resolveScreenshotEngines(true, KEEP);
    const taken = fresh.takeScreenshot(rect, loading);
    fresh.disposeScreenshotEngines(loading);
    expect(await taken).toBeNull();
    expect(mocks.captureTab).not.toHaveBeenCalled();
  });

  it("does nothing to a custom engine", () => {
    expect(() => disposeScreenshotEngines([{ onScreenshot: () => null }])).not.toThrow();
  });
});

describe("a custom engine", () => {
  const DATA_URL = "data:image/png;base64,AAAA";
  const run = (onScreenshot: CustomScreenshotEngine["onScreenshot"]) =>
    takeScreenshot(rect, [{ onScreenshot }, HTML2CANVAS]);

  it("is called within the click, as a method, with the annotated rect", async () => {
    const engine = {
      onScreenshot: vi.fn().mockResolvedValue({ dataUrl: DATA_URL, region: RENDERED.region, engine: "mine" }),
    };
    const taken = takeScreenshot(rect, [engine, HTML2CANVAS]);
    expect(engine.onScreenshot).toHaveBeenCalledExactlyOnceWith(context);
    expect(engine.onScreenshot.mock.contexts[0]).toBe(engine);
    expect(await taken).toEqual({ dataUrl: DATA_URL, region: RENDERED.region, engine: "mine" });
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("may answer synchronously and without a region", async () => {
    expect(await run(() => ({ dataUrl: DATA_URL, engine: "mine" }))).toEqual({
      dataUrl: DATA_URL,
      region: null,
      engine: "mine",
    });
  });

  it("is told what to leave out", async () => {
    document.body.innerHTML = `<siteping-widget></siteping-widget><p>text</p>
      <div data-siteping-ignore="true"><b>secret</b></div><i data-siteping-ignore="false"></i>`;
    const overlay = document.createElement("div");
    isolateFromHost(overlay);
    document.body.append(overlay);
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const inFrame = frame.contentDocument?.body as HTMLElement;
    inFrame.innerHTML = '<div data-siteping-ignore="true"><b>secret</b></div><p>text</p>';
    let ignore: (node: object) => boolean = () => false;
    let isWidget = ignore;
    await run(({ ignoreElement, isWidgetElement }) => {
      ignore = ignoreElement;
      isWidget = isWidgetElement;
      return null;
    });
    const find = (selector: string) => document.querySelector(selector) as Element;
    expect(["siteping-widget", "div", "b"].map((s) => ignore(find(s)))).toEqual([true, true, true]);
    expect(ignore(find("b").firstChild as Node)).toBe(true);
    expect(ignore(overlay)).toBe(true);
    expect(["body", "p", "i"].map((s) => ignore(find(s)))).toEqual([false, false, false]);
    expect(ignore(find("p").firstChild as Node)).toBe(false);
    expect(ignore(document)).toBe(false);
    // A same-origin frame has its own Node and Element.
    expect(ignore(inFrame.querySelector("b")?.firstChild as Node)).toBe(true);
    expect(ignore(inFrame.querySelector("p") as Element)).toBe(false);
    expect([overlay, find("div"), document].map(isWidget)).toEqual([true, false, false]);
    document.body.innerHTML = "";
  });

  it.each([[null], [undefined]])("goes on when it gives %s, without a warning", async (nothing) => {
    expect(await run(() => nothing)).toEqual(RENDERED);
    expect(warn).not.toHaveBeenCalled();
  });

  it("goes on when it throws or rejects", async () => {
    const throws = () => {
      throw new Error("sync");
    };
    expect(await run(throws)).toEqual(RENDERED);
    expect(await run(() => Promise.reject(new Error("async")))).toEqual(RENDERED);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["another format", { dataUrl: "data:image/svg+xml;base64,AAAA" }],
    ["a web address", { dataUrl: "https://img.example/1.png" }],
    ["no string", { dataUrl: 1 }],
    ["an image over the server's cap", { dataUrl: DATA_URL.padEnd(1_500_001, "A") }],
  ])("goes on with a warning when it gives %s", async (_, result) => {
    expect(await run(() => result as never)).toEqual(RENDERED);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("keeps the image but not an invalid region", async () => {
    for (const region of [{ xPct: 0, yPct: 0, wPct: 1.2, hPct: 1 }, { xPct: Number.NaN }]) {
      expect(await run(() => ({ dataUrl: DATA_URL, region: region as never, engine: "mine" }))).toEqual({
        dataUrl: DATA_URL,
        region: null,
        engine: "mine",
      });
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('is called "custom" when it gives no name the server would take', async () => {
    for (const engine of [undefined, "", 1, "x".repeat(101)]) {
      const { region } = RENDERED;
      expect(await run(() => ({ dataUrl: DATA_URL, region, engine: engine as never }))).toEqual({
        dataUrl: DATA_URL,
        region,
        engine: "custom",
      });
    }
    expect(warn).toHaveBeenCalledTimes(4);
  });
});

it("preloads nothing when no engine captures the tab", () => {
  expect(() => preloadScreenshotEngines([])).not.toThrow();
});
