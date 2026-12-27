/*!
 * Tab capture adapted from FixThisPlz (https://github.com/fixthisplz/fixthisplz).
 *
 * MIT License
 *
 * Copyright (c) 2026 the FixThisPlz contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/**
 * The `tabcapture` screenshot engine: the area around the annotation, cut out
 * of one frame of the tab the visitor shares in the browser's own prompt
 * (`getDisplayMedia`), so the image holds the pixels on their screen instead
 * of a re-rendering of the DOM.
 *
 * The mechanism is FixThisPlz's: the prompt suggests this tab, a
 * CaptureController keeps this page in front, the widget is hidden while a
 * frame captured *after* that is grabbed, and the stream stops as soon as the
 * frame is in (unless the host has it kept for the next one), on failure, or at
 * the deadline. What differs is the masking: FixThisPlz paints boxes over sensitive elements, here they are hidden along
 * with the widget, which leaves the page under them showing through, as in
 * the `html2canvas` engine.
 *
 * The widget loads it when an annotation session starts.
 */

import { type ScreenshotContext, type ScreenshotRegion, type ScreenshotResult, screenshotArea } from "@siteping/core";

/** What the capture needs to know from the widget. */
type CaptureContext = Pick<ScreenshotContext, "rect" | "isWidgetElement">;

/** One step: starting the video, or the wait for one frame. */
const STEP_TIMEOUT_MS = 5000;
/** The whole shoot, once the visitor has granted the capture. */
const DEADLINE_MS = 10_000;
const FRESH_FRAME_TRIES = 10;
/** Frames taken until one shows the page as it was measured. */
const STILL_FRAME_TRIES = 5;
const JPEG_QUALITY = 0.85;
/** The server's cap on `screenshotDataUrl` (1.5 M characters), with some room. */
const MAX_DATA_URL_LENGTH = 1_450_000;

/** Hints only: a browser ignores the ones it doesn't know, and the visitor may still share something else. */
const DISPLAY_OPTIONS = {
  video: { displaySurface: "browser" },
  audio: false,
  preferCurrentTab: true,
  selfBrowserSurface: "include",
} as const;

/** Screen Capture APIs missing from TypeScript's DOM library (Chromium only), as far as they are used. */
interface CaptureControllerLike {
  setFocusBehavior(behavior: "no-focus-change"): void;
}
interface ImageCaptureLike {
  grabFrame(): Promise<ImageBitmap>;
}
interface CaptureGlobals {
  CaptureController?: new () => CaptureControllerLike;
  ImageCapture?: new (track: MediaStreamTrack) => ImageCaptureLike;
  MediaStreamTrack?: { prototype: object };
}
interface PolicyDocument {
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
}

/**
 * Whether the browser's prompt offers tabs, and this one first
 * (`preferCurrentTab`). An unknown option is ignored silently and can't be
 * detected, so the Capture Handle API stands in for it: the same browsers have
 * both (Chrome, Edge, Opera). In the others the visitor could only share a
 * window or a screen, which gives no image.
 */
function offersTabs(): boolean {
  const { MediaStreamTrack } = globalThis as unknown as CaptureGlobals;
  return MediaStreamTrack !== undefined && "getCaptureHandle" in MediaStreamTrack.prototype;
}

/**
 * Whether the browser can capture a tab here: `getDisplayMedia` exists (no
 * phone has it, nor does a page served over plain HTTP) and offers tabs, the
 * permissions policy allows it, and the device isn't touch-only.
 */
export function canCaptureTab(): boolean {
  if (typeof navigator.mediaDevices?.getDisplayMedia !== "function" || !offersTabs()) return false;
  const { permissionsPolicy, featurePolicy } = document as unknown as PolicyDocument;
  if ((permissionsPolicy ?? featurePolicy)?.allowsFeature?.("display-capture") === false) return false;
  if (typeof window.matchMedia !== "function") return true;
  const matches = (query: string) => window.matchMedia(query).matches;
  return !matches("(pointer: coarse)") || matches("(any-pointer: fine)");
}

/** Rejects when `promise` hasn't settled after `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Tab capture timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const isPageHidden = () => document.visibilityState === "hidden";

/** Waits for `count` animation frames, or until the page is hidden: none is painted then. */
function nextFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      document.removeEventListener("visibilitychange", onVisibility);
      resolve();
    };
    const onVisibility = () => {
      if (isPageHidden()) done();
    };
    const step = (left: number) => {
      if (left <= 0) done();
      else requestAnimationFrame(() => step(left - 1));
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (isPageHidden()) done();
    else step(count);
  });
}

/**
 * The elements the host masks with `data-siteping-ignore="true"`, in open
 * shadow roots and same-origin frames too. The widget's own surfaces carry the
 * same attribute and are left out.
 */
function maskedElements(
  root: Document | ShadowRoot,
  isWidgetElement: CaptureContext["isWidgetElement"],
): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const element of root.querySelectorAll<HTMLElement>("*")) {
    if (element.getAttribute("data-siteping-ignore") === "true" && !isWidgetElement(element)) found.push(element);
    if (element.shadowRoot) found.push(...maskedElements(element.shadowRoot, isWidgetElement));
    if (element.localName === "iframe") {
      // Null for a frame of another origin.
      const frame = (element as HTMLIFrameElement).contentDocument;
      if (frame) found.push(...maskedElements(frame, isWidgetElement));
    }
  }
  return found;
}

interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const isEmpty = ({ left, top, right, bottom }: Area) => right <= left || bottom <= top;

const intersect = (a: Area, b: Area): Area => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

/**
 * An area of a document's viewport, in the viewport of the whole tab: the
 * document may be in frames. Null when one of those is of another origin,
 * which doesn't tell where it is.
 */
function areaInTab(area: Area, view: Window): Area | null {
  if (view === view.parent) return area;
  const frame = view.frameElement as HTMLElement | null;
  const outer = frame?.ownerDocument.defaultView;
  if (!frame || !outer) return null;
  const box = frame.getBoundingClientRect();
  const { paddingLeft, paddingTop } = getComputedStyle(frame);
  // A transform on the frame scales what is in it.
  const scaleX = box.width / frame.offsetWidth || 1;
  const scaleY = box.height / frame.offsetHeight || 1;
  const x = (value: number) => box.left + (frame.clientLeft + (Number.parseFloat(paddingLeft) || 0) + value) * scaleX;
  const y = (value: number) => box.top + (frame.clientTop + (Number.parseFloat(paddingTop) || 0) + value) * scaleY;
  const inOuter = { left: x(area.left), top: y(area.top), right: x(area.right), bottom: y(area.bottom) };
  return areaInTab(intersect(inOuter, box), outer);
}

/** The part of the page the tab shows; smaller than the window when the visitor pinch-zooms. */
function visibleArea(): Area {
  const { innerWidth, innerHeight, visualViewport } = window.top as Window;
  const { offsetLeft: left = 0, offsetTop: top = 0, scale = 1 } = visualViewport ?? {};
  return { left, top, right: left + innerWidth / scale, bottom: top + innerHeight / scale };
}

/**
 * Hides elements and returns how to show them again.
 *
 * `opacity` rather than `visibility`: a descendant can't opt out of it, in a
 * shadow root or not, and a focused field keeps its focus. It doesn't reach
 * two kinds of content, hidden on their own: a dialog or popover, which the
 * browser draws in the top layer, and the children of a `display: contents`
 * element, which has no box to fade. Inline styles, set through the CSSOM: a
 * strict `style-src` doesn't restrict them.
 */
function hideElements(elements: Iterable<HTMLElement>): () => void {
  const saved = new Map<HTMLElement, Array<[property: string, value: string, priority: string]>>();
  const hide = (element: HTMLElement) => {
    if (saved.has(element) || !element.style) return;
    const contents = getComputedStyle(element).display === "contents";
    const properties = contents
      ? ["visibility", "transition-property"] // its own text; the children follow
      : ["opacity", "transition-property"];
    saved.set(
      element,
      properties.map((name) => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]),
    );
    element.style.setProperty("transition-property", "none", "important");
    element.style.setProperty(contents ? "visibility" : "opacity", contents ? "hidden" : "0", "important");
    if (contents) for (const child of element.children) hide(child as HTMLElement);
    for (const layered of element.querySelectorAll<HTMLElement>("dialog, [popover]")) hide(layered);
  };
  for (const element of elements) hide(element);

  return () => {
    // Shown first, and the transitions given back once that is computed:
    // otherwise an element with a transition on `opacity` would fade in.
    for (const property of [0, 1]) {
      for (const [element, styles] of saved) {
        const [name, value, priority] = styles[property] as [string, string, string];
        element.style.setProperty(name, value, priority);
        if (property === 0) void getComputedStyle(element).opacity;
      }
    }
    saved.clear();
  };
}

/** A drawable frame, and how to release it. */
interface Frame {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/**
 * A frame captured after `notBefore` (`performance.now()` clock). The capture
 * lags a few frames behind the page under load: without the check the widget,
 * hidden a moment ago, could still be in the image. `ImageCapture.grabFrame()`
 * (Chromium) forces a new frame, so a static page delivers one too. A browser
 * that doesn't date its frames gives the next one it delivers.
 */
async function grabFreshFrame(track: MediaStreamTrack, notBefore: number): Promise<Frame> {
  const { ImageCapture } = globalThis as unknown as CaptureGlobals;
  const grabber = ImageCapture ? new ImageCapture(track) : null;

  if (isPageHidden() && grabber) {
    // Another tab or window is in front: video callbacks are paused here.
    const grabbed = grabber.grabFrame();
    try {
      const bitmap = await withTimeout(grabbed, STEP_TIMEOUT_MS);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch (err) {
      // It may still arrive, and nobody would close it.
      grabbed.then(
        (late) => late.close(),
        () => {},
      );
      throw err;
    }
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  const release = () => {
    video.pause();
    video.srcObject = null;
  };
  const nextFrame = () =>
    withTimeout(
      new Promise<VideoFrameCallbackMetadata>((resolve) => {
        video.requestVideoFrameCallback((_now, metadata) => resolve(metadata));
        grabber?.grabFrame().then(
          (bitmap) => bitmap.close(),
          () => {},
        );
      }),
      STEP_TIMEOUT_MS,
    );
  try {
    await withTimeout(video.play(), STEP_TIMEOUT_MS);
    if (typeof video.requestVideoFrameCallback === "function") {
      for (let tries = 1; ; tries++) {
        const metadata = await nextFrame();
        const capturedAt = metadata.captureTime ?? metadata.presentationTime;
        if (capturedAt === undefined || capturedAt >= notBefore) break;
        if (tries >= FRESH_FRAME_TRIES) throw new Error("No fresh frame");
      }
    }
    if (!video.videoWidth) throw new Error("No video frame");
    return { source: video, width: video.videoWidth, height: video.videoHeight, release };
  } catch (err) {
    release();
    throw err;
  }
}

/**
 * JPEG `data:` URL of one area of the frame, scaled down until the server
 * accepts it. `visible` is what the whole frame shows.
 */
function encodeArea({ source, width, height }: Frame, visible: Area, area: Area): string {
  const scaleX = width / (visible.right - visible.left);
  const scaleY = height / (visible.bottom - visible.top);
  const x = Math.round((area.left - visible.left) * scaleX);
  const y = Math.round((area.top - visible.top) * scaleY);
  const cropWidth = Math.max(1, Math.round((area.right - area.left) * scaleX));
  const cropHeight = Math.max(1, Math.round((area.bottom - area.top) * scaleY));
  const canvas = document.createElement("canvas");
  for (let scale = 1; scale > 0.1; scale *= 0.8) {
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D context");
    context.drawImage(source, x, y, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl;
  }
  throw new Error("Image too large");
}

/** Where the annotated area sits in the image, as fractions of it. Null when it was scrolled out of view. */
function regionIn(crop: Area, rect: Area): ScreenshotRegion | null {
  const shown = intersect(rect, crop);
  if (isEmpty(shown)) return null;
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  const width = crop.right - crop.left;
  const height = crop.bottom - crop.top;
  return {
    xPct: round((shown.left - crop.left) / width),
    yPct: round((shown.top - crop.top) / height),
    wPct: round((shown.right - shown.left) / width),
    hPct: round((shown.bottom - shown.top) / height),
  };
}

const toArea = ({ x, y, width, height }: CaptureContext["rect"]): Area => ({
  left: x,
  top: y,
  right: x + width,
  bottom: y + height,
});

/** The viewport of this page, without its scrollbars. */
function viewport(): Area {
  const { clientWidth = 0, clientHeight = 0 } = document.scrollingElement ?? {};
  return { left: 0, top: 0, right: clientWidth || window.innerWidth, bottom: clientHeight || window.innerHeight };
}

const stopStream = (stream: MediaStream | null) => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

/** The stream of the shared tab, from the browser's prompt to its end. */
export interface TabShare {
  /** The kept stream, or a new one from the browser's prompt, opened before any wait. */
  open: () => Promise<MediaStream>;
  /** Hands a stream back after a picture: it stops, or is kept when it gave one. */
  close: (stream: MediaStream, taken: boolean) => void;
  /** Stops the kept stream, and keeps none from then on. */
  dispose: () => void;
}

/**
 * With `keepSharing`, a stream that gave a picture serves the next ones until
 * the visitor stops sharing. One that failed isn't kept: a new prompt is the
 * way out of a stream that delivers nothing, or shows the wrong thing.
 */
export function createTabShare(keepSharing: boolean): TabShare {
  let keep = keepSharing;
  let kept: MediaStream | null = null;
  return {
    open: async () => {
      if (kept?.getVideoTracks()[0]?.readyState === "live") return kept;
      const { CaptureController } = globalThis as unknown as CaptureGlobals;
      // Sharing another tab or window must not bring it to the front: this page
      // would stop painting.
      const controller = CaptureController ? new CaptureController() : null;
      const stream = await navigator.mediaDevices.getDisplayMedia(
        (controller ? { ...DISPLAY_OPTIONS, controller } : DISPLAY_OPTIONS) as DisplayMediaStreamOptions,
      );
      try {
        controller?.setFocusBehavior("no-focus-change"); // must run as soon as the prompt resolves
      } catch {
        // A whole screen: nothing to keep in front.
      }
      return stream;
    },
    close: (stream, taken) => {
      const next = keep && taken ? stream : null;
      if (stream !== next) stopStream(stream);
      if (kept !== next && kept !== stream) stopStream(kept);
      kept = next;
    },
    dispose: () => {
      keep = false;
      stopStream(kept);
      kept = null;
    },
  };
}

/**
 * Asks the visitor to share the tab, unless `share` still has it, and returns the area around the annotation
 * from one frame of it, as far as the viewport shows it. Rejects when they
 * refuse, when they share a window or a screen, and on any failure.
 *
 * Reach it from the visitor's click with no wait in between: the browser only
 * opens the prompt on a user gesture.
 */
export async function captureTab(
  { rect, isWidgetElement }: CaptureContext,
  share: TabShare,
): Promise<ScreenshotResult> {
  const { scrollX, scrollY } = window;
  const stream = await share.open();

  let restore = () => {};
  let expired = false;
  let taken = false;
  const shoot = async (): Promise<ScreenshotResult> => {
    const track = stream.getVideoTracks()[0];
    if (!track) throw new Error("No video track");
    // Where the page sits in a window or a screen is unknown, so the area can't
    // be cut out. Another window may also show the masked content.
    if (track.getSettings().displaySurface !== "browser") {
      throw new Error("A window or a screen was shared instead of a tab");
    }

    const widgetSurfaces = (Array.from(document.body.children) as HTMLElement[]).filter(isWidgetElement);
    restore = hideElements([...widgetSurfaces, ...maskedElements(document, isWidgetElement)]);
    await nextFrames(3); // the page is painted without them by now

    // Where the annotation, and what the image shows, are now: the visitor may
    // scroll, and the browser's "sharing this tab" bar resizes the page.
    const measure = () => {
      const now = {
        x: rect.x + scrollX - window.scrollX,
        y: rect.y + scrollY - window.scrollY,
        width: rect.width,
        height: rect.height,
      };
      const area = areaInTab(toArea(now), window);
      const picture = areaInTab(intersect(toArea(screenshotArea(now)), viewport()), window);
      if (!area || !picture) throw new Error("The page is in a frame of another origin");
      const visible = visibleArea();
      return { visible, area, crop: intersect(picture, visible) };
    };
    for (let tries = 1; ; tries++) {
      if (expired) throw new Error("Tab capture timed out");
      const place = measure();
      const { visible, crop } = place;
      const region = regionIn(crop, place.area);
      if (!region) throw new Error("The annotated area is out of view");
      const frame = await grabFreshFrame(track, performance.now());
      try {
        // Moved in between: the frame may show another state than the one measured.
        if (JSON.stringify(measure()) === JSON.stringify(place)) {
          restore();
          return { dataUrl: encodeArea(frame, visible, crop), region, engine: "tabcapture" };
        }
      } finally {
        frame.release();
      }
      if (tries >= STILL_FRAME_TRIES) throw new Error("The page keeps moving");
    }
  };

  try {
    const screenshot = await withTimeout(shoot(), DEADLINE_MS);
    taken = true;
    return screenshot;
  } finally {
    expired = true;
    restore();
    share.close(stream, taken);
  }
}
