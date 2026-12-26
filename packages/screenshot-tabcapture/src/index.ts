import type { CustomScreenshotEngine } from "@siteping/core";
import { canCaptureTab, captureTab } from "./capture.js";

/**
 * A screenshot engine for the widget's `screenshotEngine` that captures the
 * tab the visitor shares in the browser's own prompt. It leaves its place to
 * the next engine where a tab can't be captured (phones, plain HTTP, browsers
 * other than Chrome, Edge and Opera) and when the visitor refuses. The
 * widget's `"tabcapture"` is this engine.
 */
export function createTabCaptureEngine(): CustomScreenshotEngine {
  // No wait before `captureTab`: the prompt only opens on the visitor's click.
  return { onScreenshot: (context) => (canCaptureTab() ? captureTab(context) : null) };
}
