import type { CustomScreenshotEngine, Html2CanvasEngineOptions } from "@siteping/core";
import { captureAnnotatedScreenshot } from "./capture.js";

/**
 * A screenshot engine for the widget's `screenshotEngine` that rebuilds the
 * area around the annotation from the DOM, with html2canvas-pro. The visitor
 * sees nothing. The widget's `"html2canvas"` is this engine.
 */
export function createHtml2CanvasEngine(options: Html2CanvasEngineOptions = {}): CustomScreenshotEngine {
  return { onScreenshot: ({ rect }) => captureAnnotatedScreenshot(rect, options) };
}
