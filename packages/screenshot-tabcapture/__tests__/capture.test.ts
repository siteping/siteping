// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canCaptureTab, captureTab as captureWith, createTabShare } from "../src/capture.js";
import { createTabCaptureEngine } from "../src/index.js";

// jsdom has no screen capture, video or canvas: these stand in for them, and
// e2e/tab-capture.spec.ts reads the pixels in a real browser.

const stop = vi.fn();
/** The track of each stream the visitor shared. */
let tracks: { readyState: string }[] = [];
const getDisplayMedia = vi.fn();
const setFocusBehavior = vi.fn();
const drawImage = vi.fn();
/** The part of the frame that is in the image: x, y, width, height. */
const crop = () => drawImage.mock.lastCall?.slice(1, 5);
/** Runs when a frame is grabbed: what the page looks like in the picture. */
let onGrab = () => {};
let displaySurface = "browser";
let dataUrl = "data:image/jpeg;base64,FRAME";

const captureTab = (context: Parameters<typeof captureWith>[0]) => captureWith(context, createTabShare(false));

const rect = new DOMRect(300, 200, 200, 100); // of a 1024x768 viewport
/** What the widget passes: its own elements are marked `data-widget` here. */
const context = {
  rect,
  ignoreElement: () => false,
  isWidgetElement: (node: object) => (node as Element).hasAttribute("data-widget"),
};

function add(html: string): HTMLElement {
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const element = holder.firstElementChild as HTMLElement;
  document.body.append(element);
  return element;
}

beforeEach(() => {
  stop.mockReset();
  tracks = [];
  setFocusBehavior.mockReset();
  drawImage.mockReset();
  onGrab = () => {};
  displaySurface = "browser";
  dataUrl = "data:image/jpeg;base64,FRAME";
  getDisplayMedia.mockReset().mockImplementation(async () => {
    const track = {
      readyState: "live",
      getSettings: () => ({ displaySurface }),
      stop: () => {
        track.readyState = "ended";
        stop();
      },
    };
    tracks.push(track);
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  });
  vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia } });
  vi.stubGlobal("MediaStream", class {});
  vi.stubGlobal(
    "MediaStreamTrack",
    class {
      getCaptureHandle() {}
    },
  );
  vi.stubGlobal(
    "CaptureController",
    class {
      setFocusBehavior = setFocusBehavior;
    },
  );
  const video = HTMLVideoElement.prototype;
  Object.defineProperty(video, "srcObject", { value: null, writable: true, configurable: true });
  Object.defineProperty(video, "videoWidth", { value: 1024, configurable: true });
  Object.defineProperty(video, "videoHeight", { value: 768, configurable: true });
  vi.spyOn(video, "pause").mockImplementation(() => {});
  vi.spyOn(video, "play").mockImplementation(async () => onGrab());
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => dataUrl);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("canCaptureTab", () => {
  it("needs getDisplayMedia, which phones and plain HTTP pages lack", () => {
    expect(canCaptureTab()).toBe(true);
    vi.stubGlobal("navigator", { mediaDevices: {} });
    expect(canCaptureTab()).toBe(false);
    vi.stubGlobal("navigator", {});
    expect(canCaptureTab()).toBe(false);
  });

  it("needs the Capture Handle API, the sign of a prompt that offers tabs", async () => {
    vi.stubGlobal("MediaStreamTrack", class {});
    expect(canCaptureTab()).toBe(false);
    // Firefox and Safari go to the next engine without a prompt.
    expect(await createTabCaptureEngine().onScreenshot(context)).toBeNull();
    expect(getDisplayMedia).not.toHaveBeenCalled();
    vi.stubGlobal("MediaStreamTrack", undefined);
    expect(canCaptureTab()).toBe(false);
  });

  it("is off on a touch-only device, on with a mouse next to the touch screen", () => {
    const pointers = (matching: string[]) =>
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: matching.includes(query) }));
    pointers(["(pointer: coarse)"]);
    expect(canCaptureTab()).toBe(false);
    pointers(["(pointer: coarse)", "(any-pointer: fine)"]);
    expect(canCaptureTab()).toBe(true);
  });

  it("follows the permissions policy", () => {
    const allowsFeature = vi.fn().mockReturnValue(false);
    Object.defineProperty(document, "permissionsPolicy", { value: { allowsFeature }, configurable: true });
    try {
      expect(canCaptureTab()).toBe(false);
      expect(allowsFeature).toHaveBeenCalledWith("display-capture");
    } finally {
      Reflect.deleteProperty(document, "permissionsPolicy");
    }
  });
});

describe("captureTab", () => {
  it("suggests this tab, returns the area around the annotation, and stops the stream", async () => {
    const shot = captureTab(context);
    expect(getDisplayMedia).toHaveBeenCalledOnce(); // before any wait
    expect(getDisplayMedia.mock.calls[0]?.[0]).toMatchObject({ preferCurrentTab: true, selfBrowserSurface: "include" });
    expect(await shot).toEqual({
      dataUrl,
      region: { xPct: 0.2727, yPct: 0.2727, wPct: 0.4545, hPct: 0.4545 },
      engine: "tabcapture",
    });
    expect(crop()).toEqual([180, 140, 440, 220]);
    expect(setFocusBehavior).toHaveBeenCalledWith("no-focus-change");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("crops in the pixels of the frame, on a screen of a higher density", async () => {
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { value: 2048, configurable: true });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { value: 1536, configurable: true });
    await captureTab(context);
    expect(crop()).toEqual([360, 280, 880, 440]);
  });

  it("cuts the area at the edges of the viewport", async () => {
    const { region } = await captureTab({ ...context, rect: new DOMRect(-100, 576, 356, 400) });
    expect(crop()).toEqual([0, 356, 470, 412]);
    expect(region).toEqual({ xPct: 0, yPct: 0.534, wPct: 0.5451, hPct: 0.466 });
  });

  it("follows the page when it scrolls during the capture", async () => {
    vi.stubGlobal("scrollY", 0);
    let grabs = 0;
    onGrab = () => {
      if (++grabs === 1) vi.stubGlobal("scrollY", 100);
    };
    await captureTab(context);
    expect(grabs).toBe(2); // the first frame may show either position
    expect(crop()).toEqual([180, 40, 440, 220]);
  });

  it("gives no image of a page that keeps moving", async () => {
    let y = 0;
    onGrab = () => vi.stubGlobal("scrollY", ++y);
    await expect(captureTab(context)).rejects.toThrow("keeps moving");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("gives no image of an area out of view, even with its surroundings in view", async () => {
    await expect(captureTab({ ...context, rect: new DOMRect(0, 780, 100, 100) })).rejects.toThrow("out of view");
  });

  it("zooms with the visitor's pinch", async () => {
    vi.stubGlobal("visualViewport", { offsetLeft: 256, offsetTop: 192, scale: 2 });
    await captureTab(context);
    expect(crop()).toEqual([0, 0, 728, 336]);
  });

  it.each(["window", "monitor", undefined])("refuses a shared %s, where the area can't be found", async (surface) => {
    displaySurface = surface as string;
    await expect(captureTab(context)).rejects.toThrow("instead of a tab");
    expect(drawImage).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("hides the widget and the masked elements in the picture only", async () => {
    const surface = add('<div data-widget style="opacity: 0.9; transition: opacity 1s"></div>');
    const masked = add('<p data-siteping-ignore="true">4242</p>');
    const unmasked = add('<p data-siteping-ignore="false">shown</p>');
    const host = add("<x-card></x-card>");
    host.attachShadow({ mode: "open" }).innerHTML = '<b data-siteping-ignore="true">secret</b>';
    const inShadow = host.shadowRoot?.querySelector("b") as HTMLElement;
    const frame = add("<iframe></iframe>") as HTMLIFrameElement;
    const inFrame = frame.contentDocument?.createElement("i") as HTMLElement;
    inFrame.setAttribute("data-siteping-ignore", "true");
    frame.contentDocument?.body.append(inFrame);

    const elements = [surface, masked, unmasked, inShadow, inFrame];
    let inPicture: string[] = [];
    onGrab = () => {
      inPicture = elements.map((element) => element.style.opacity);
    };
    await captureTab(context);

    expect(inPicture).toEqual(["0", "0", "", "0", "0"]);
    expect(elements.map((element) => element.style.opacity)).toEqual(["0.9", "", "", "", ""]);
    expect(surface.style.getPropertyPriority("opacity")).toBe("");
    expect(masked.style.cssText).toBe("");
  });

  it("hides what the opacity of a masked element doesn't reach", async () => {
    const dialogHolder = add('<div data-siteping-ignore="true"><dialog>secret</dialog></div>');
    const boxless = add('<div data-siteping-ignore="true" style="display: contents">secret <b>child</b></div>');
    let inPicture: string[] = [];
    onGrab = () => {
      inPicture = [
        (dialogHolder.firstElementChild as HTMLElement).style.opacity,
        boxless.style.visibility,
        (boxless.firstElementChild as HTMLElement).style.opacity,
      ];
    };
    await captureTab(context);
    expect(inPicture).toEqual(["0", "hidden", "0"]);
    expect(boxless.style.visibility).toBe("");
  });

  it("rejects when the visitor refuses", async () => {
    getDisplayMedia.mockRejectedValue(new DOMException("Permission denied", "NotAllowedError"));
    await expect(captureTab(context)).rejects.toThrow("Permission denied");
  });

  it("shows the page again and stops the stream when no frame comes", async () => {
    const masked = add('<p data-siteping-ignore="true">4242</p>');
    onGrab = () => {
      throw new Error("no frame");
    };
    await expect(captureTab(context)).rejects.toThrow("no frame");
    expect(masked.style.cssText).toBe("");
    expect(stop).toHaveBeenCalledOnce();
  });

  it("gives up at the deadline, with the page shown again", async () => {
    vi.useFakeTimers();
    try {
      const masked = add('<p data-siteping-ignore="true">4242</p>');
      vi.spyOn(HTMLVideoElement.prototype, "play").mockReturnValue(new Promise(() => {}));
      const outcome = expect(captureTab(context)).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(10_000);
      await outcome;
      expect(masked.style.cssText).toBe("");
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("scales an image down until the server accepts it", async () => {
    const widths: number[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(function (this: HTMLCanvasElement) {
      widths.push(this.width);
      return widths.length < 3 ? "x".repeat(1_500_000) : "small";
    });
    expect((await captureTab(context)).dataUrl).toBe("small");
    expect(widths).toEqual([440, 352, 282]);
  });
});

describe("createTabCaptureEngine", () => {
  it("opens the prompt before any wait", async () => {
    const shot = createTabCaptureEngine().onScreenshot(context);
    expect(getDisplayMedia).toHaveBeenCalledOnce();
    expect(await shot).toMatchObject({ dataUrl });
  });

  it("gives nothing where a tab can't be captured", async () => {
    vi.stubGlobal("navigator", {});
    expect(await createTabCaptureEngine().onScreenshot(context)).toBeNull();
  });
});

describe("keepSharing", () => {
  const live = () => tracks.map(({ readyState }) => readyState === "live");

  it("asks on each picture by default, and stops sharing after it", async () => {
    const engine = createTabCaptureEngine();
    await engine.onScreenshot(context);
    await engine.onScreenshot(context);
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);
    expect(live()).toEqual([false, false]);
  });

  it("asks once, and takes the next pictures from the same stream", async () => {
    const engine = createTabCaptureEngine({ keepSharing: true });
    await engine.onScreenshot(context);
    expect(live()).toEqual([true]);
    expect(await engine.onScreenshot({ ...context, rect: new DOMRect(400, 300, 200, 100) })).toMatchObject({ dataUrl });
    expect(crop()).toEqual([280, 240, 440, 220]);
    expect(getDisplayMedia).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
  });

  it("asks again once the visitor stopped sharing", async () => {
    const engine = createTabCaptureEngine({ keepSharing: true });
    await engine.onScreenshot(context);
    (tracks[0] as { readyState: string }).readyState = "ended";
    await engine.onScreenshot(context);
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);
    expect(live()).toEqual([false, true]);
  });

  it("asks again after a refusal", async () => {
    const engine = createTabCaptureEngine({ keepSharing: true });
    getDisplayMedia.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
    await expect(engine.onScreenshot(context)).rejects.toThrow("Permission denied");
    await engine.onScreenshot(context);
    expect(getDisplayMedia).toHaveBeenCalledTimes(2);
  });

  it("keeps neither a window nor a stream that stopped giving pictures", async () => {
    const engine = createTabCaptureEngine({ keepSharing: true });
    displaySurface = "window";
    await expect(engine.onScreenshot(context)).rejects.toThrow("instead of a tab");
    expect(live()).toEqual([false]);

    displaySurface = "browser";
    await engine.onScreenshot(context);
    onGrab = () => {
      throw new Error("no frame");
    };
    await expect(engine.onScreenshot(context)).rejects.toThrow("no frame");
    expect(live()).toEqual([false, false]);
  });

  it("stops sharing on dispose, also when a picture is being taken", async () => {
    const idle = createTabCaptureEngine({ keepSharing: true });
    await idle.onScreenshot(context);
    idle.dispose();
    expect(live()).toEqual([false]);

    const busy = createTabCaptureEngine({ keepSharing: true });
    const shot = busy.onScreenshot(context);
    busy.dispose();
    await shot;
    expect(live()).toEqual([false, false]);
  });

  it("keeps one stream only when two pictures were asked for at once", async () => {
    const engine = createTabCaptureEngine({ keepSharing: true });
    await Promise.all([engine.onScreenshot(context), engine.onScreenshot(context)]);
    expect(live().filter(Boolean)).toHaveLength(1);
  });
});
