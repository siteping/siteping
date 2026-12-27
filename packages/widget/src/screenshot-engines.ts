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
 * Give the list to {@link disposeScreenshotEngines} in the end.
 */
export function resolveScreenshotEngines(
  enabled: boolean | undefined,
  setting: ScreenshotEngine | readonly ScreenshotEngine[] | undefined,
): ScreenshotEngine[] {
  if (!enabled) return [];
  const engines: readonly ScreenshotEngine[] = [setting ?? { engine: "html2canvas" as const }].flat();
  return engines.flatMap((engine) => {
    // Plain JS may pass anything.
    if (isCustomEngine(engine)) return engine;
    // A copy: widgets that share a configuration don't share the engine made from it.
    if (isBuiltIn(engine)) return { ...engine };
    console.warn("[siteping] Invalid screenshotEngine entry, skipped:", engine);
    return [];
  });
}

/** A built-in engine, once made. `dispose` lets go of what it keeps between two images. */
type CreatedEngine = CustomScreenshotEngine & { dispose?: () => void };

/** Makes a built-in engine from its options. */
type Factories = {
  [Name in ScreenshotEngineName]: (options?: ScreenshotEngineOptions[Name]) => CreatedEngine;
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

/** The engine made from each entry of a list, kept from one image to the next. */
const created = new WeakMap<object, CreatedEngine>();

/** Synchronous once the engine is loaded. */
function builtInEngine<Name extends ScreenshotEngineName>(
  entry: BuiltInScreenshotEngine<Name>,
): CreatedEngine | Promise<CreatedEngine> {
  const create = (factory: Factories[Name]): CreatedEngine => {
    const engine = created.get(entry) ?? factory(entry.options);
    created.set(entry, engine);
    return engine;
  };
  const factory = loaded[entry.engine];
  return factory ? create(factory) : load(entry.engine).then(create);
}

/** Empties the list, so that an image being taken tries no further engine, and ends what the engines keep. */
export function disposeScreenshotEngines(engines: ScreenshotEngine[]): void {
  for (const entry of engines.splice(0)) {
    if (isCustomEngine(entry)) continue;
    created.get(entry)?.dispose?.();
    // One still being downloaded for an image must not open a prompt anymore.
    created.set(entry, { onScreenshot: () => null });
  }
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
  const ready = isCustomEngine(resolved) ? resolved : builtInEngine(resolved);
  // No wait without a download: the prompt only opens on the visitor's click.
  const engine = ready instanceof Promise ? await ready : ready;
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
