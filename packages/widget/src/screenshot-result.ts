import type { ScreenshotRegion, ScreenshotResult } from "@siteping/core";

/** The server's cap on `screenshotDataUrl`: a longer one fails the whole feedback. */
const MAX_DATA_URL_LENGTH = 1_500_000;
/** The server's cap on `screenshotEngine`. */
const MAX_ENGINE_LENGTH = 100;

function isRegion(region: ScreenshotRegion): boolean {
  return [region.xPct, region.yPct, region.wPct, region.hPct].every((value) => value >= 0 && value <= 1);
}

/**
 * Check what an engine returned: the server refuses a feedback, comment
 * included, over an image, a region or an engine name it can't accept. Throws
 * on such an image; drops such a region, and calls an engine without a usable
 * name "custom", with a warning.
 */
export function checkScreenshotResult({ dataUrl, region, engine }: ScreenshotResult): ScreenshotResult {
  if (typeof dataUrl !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl)) {
    throw new Error("dataUrl must be a base64 data: URL of a JPEG, PNG or WebP image");
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error(`dataUrl is ${dataUrl.length} characters long, the maximum is ${MAX_DATA_URL_LENGTH}`);
  }
  const result: ScreenshotResult = { dataUrl, region: null, engine };
  if (typeof engine !== "string" || !engine || engine.length > MAX_ENGINE_LENGTH) {
    console.warn(
      `[siteping] Screenshot engine name ignored, it must have 1 to ${MAX_ENGINE_LENGTH} characters:`,
      engine,
    );
    result.engine = "custom";
  }
  if (region && isRegion(region)) result.region = region;
  else if (region) {
    console.warn("[siteping] Screenshot region ignored, its values must be fractions from 0 to 1:", region);
  }
  return result;
}
