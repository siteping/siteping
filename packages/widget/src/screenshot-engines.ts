import type {
  BuiltInScreenshotEngine,
  CustomScreenshotEngine,
  ScreenshotEngine,
  ScreenshotEngineName,
  ScreenshotEngineOptions,
  ScreenshotResult,
} from "@siteping/core";
import { isWidgetSurface } from "./host-isolation.js";

const isBuiltIn = (engine: ScreenshotEngine): engine is BuiltInScreenshotEngine =>
  Object.hasOwn(LOADERS, (engine as Partial<BuiltInScreenshotEngine> | null)?.engine ?? "");

export const isCustomEngine = (engine: ScreenshotEngine | undefined): engine is CustomScreenshotEngine =>
  typeof (engine as Partial<CustomScreenshotEngine> | null | undefined)?.onScreenshot === "function";

/**
 * The engines to try, in order. Empty when screenshots are off, `html2canvas`
 * when `screenshotEngine` isn't set. An invalid one is skipped with a warning.
 */
export function resolveScreenshotEngines(
  enabled: boolean | undefined,
  setting: ScreenshotEngine | readonly ScreenshotEngine[] | undefined,
): ScreenshotEngine[] {
  if (!enabled) return [];
  const engines: readonly ScreenshotEngine[] = [setting ?? { engine: "html2canvas" as const }].flat();
  return engines.filter((engine) => {
    // Plain JS may pass anything.
    if (isCustomEngine(engine) || isBuiltIn(engine)) return true;
    console.warn("[siteping] Invalid screenshotEngine entry, skipped:", engine);
    return false;
  });
}

/** Makes a built-in engine from its options. */
type Factories = {
  [Name in ScreenshotEngineName]: (options?: ScreenshotEngineOptions[Name]) => CustomScreenshotEngine;
};

/** Each built-in engine is a package of its own, loaded on first use. */
const LOADERS: { [Name in ScreenshotEngineName]: () => Promise<Factories[Name]> } = {
  tabcapture: async () => (await import("@siteping/screenshot-tabcapture")).createTabCaptureEngine,
  html2canvas: async () => (await import("@siteping/screenshot-html2canvas")).createHtml2CanvasEngine,
};
const loaded: Partial<Factories> = {};

async function load<Name extends ScreenshotEngineName>(name: Name): Promise<Factories[Name]> {
  const factory: Factories[Name] = await LOADERS[name]();
  loaded[name] = factory;
  return factory;
}

/** Synchronous once the engine is loaded. */
function createEngine<Name extends ScreenshotEngineName>({
  engine,
  options,
}: BuiltInScreenshotEngine<Name>): CustomScreenshotEngine | Promise<CustomScreenshotEngine> {
  const factory = loaded[engine];
  return factory ? factory(options) : load(engine).then((create) => create(options));
}

/**
 * Load the tab capture ahead of the submit, when it is enabled. The browser
 * only opens its prompt right after the visitor's click on Send, which a
 * download in between could outlast.
 */
export function preloadScreenshotEngines(engines: readonly ScreenshotEngine[]): void {
  // A failed download is retried, and reported, by the capture.
  const listed = engines.some((engine) => !isCustomEngine(engine) && engine.engine === "tabcapture");
  if (listed && !loaded.tabcapture) load("tabcapture").catch(() => {});
}

const isWidgetElement = (node: object): boolean => isWidgetSurface(node as Node);

/**
 * What an engine leaves out of its image. No `instanceof`: a node of a
 * same-origin frame belongs to that frame's own `Node` and `Element`.
 */
function ignoreElement(node: object): boolean {
  const { nodeType, parentElement } = node as Node;
  const element = nodeType === 1 ? (node as Element) : parentElement;
  return Boolean(element?.closest('siteping-widget, [data-siteping-ignore="true"]')) || isWidgetElement(node);
}

async function runEngine(resolved: ScreenshotEngine, rect: DOMRect): Promise<ScreenshotResult | null> {
  const created = isCustomEngine(resolved) ? resolved : createEngine(resolved);
  // No wait without a download: the prompt only opens on the visitor's click.
  const engine = created instanceof Promise ? await created : created;
  const result = await engine.onScreenshot({ rect, ignoreElement, isWidgetElement });
  if (!result) return null;
  const { checkScreenshotResult } = await import("./screenshot-result.js");
  return checkScreenshotResult(result);
}

/**
 * Take the screenshot with the first engine that works. One that isn't
 * available here, that the visitor refuses, that gives nothing or that fails
 * leaves its place to the next. Null when none is left: the feedback goes
 * without an image.
 *
 * Call it from the visitor's click, with no wait in between: the first engine
 * may open a prompt that needs one.
 */
export async function takeScreenshot(
  rect: DOMRect,
  engines: readonly ScreenshotEngine[],
): Promise<ScreenshotResult | null> {
  for (const engine of engines) {
    try {
      const screenshot = await runEngine(engine, rect);
      if (screenshot) return screenshot;
    } catch (err) {
      const name = isCustomEngine(engine) ? "(custom)" : `"${engine.engine}"`;
      console.warn(`[siteping] Screenshot engine ${name} failed:`, err);
    }
  }
  return null;
}
