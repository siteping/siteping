import type { CustomScreenshotEngine, TabCaptureEngineOptions } from "@siteping/core";
import { canCaptureTab, captureTab, createTabShare } from "./capture.js";

/**
 * A screenshot engine for the widget's `screenshotEngine` that captures the
 * tab the visitor shares in the browser's own prompt. It leaves its place to
 * the next engine where a tab can't be captured (phones, plain HTTP, browsers
 * other than Chrome, Edge and Opera) and when the visitor refuses. The
 * widget's `"tabcapture"` is this engine.
 *
 * With `keepSharing`, one engine keeps the tab shared from picture to picture:
 * reuse it, and `dispose` of it to stop sharing.
 */
export function createTabCaptureEngine({
  keepSharing = false,
}: TabCaptureEngineOptions = {}): CustomScreenshotEngine & {
  dispose: () => void;
} {
  const share = createTabShare(keepSharing);
  return {
    // No wait before `captureTab`: the prompt only opens on the visitor's click.
    onScreenshot: (context) => (canCaptureTab() ? captureTab(context, share) : null),
    dispose: share.dispose,
  };
}
