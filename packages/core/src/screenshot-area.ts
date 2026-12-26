import type { ScreenshotContext } from "./types.js";

/**
 * The area a built-in screenshot engine pictures: the annotated rect plus the
 * page around it, in the same coordinates. The padding is 60% of the rect's
 * size (48px floor, 280/220px ceiling): small rects still get enough context
 * to be recognizable, huge ones don't balloon the image.
 */
export function screenshotArea({ x, y, width, height }: ScreenshotContext["rect"]): ScreenshotContext["rect"] {
  const padX = Math.min(280, Math.max(48, width * 0.6));
  const padY = Math.min(220, Math.max(48, height * 0.6));
  return { x: x - padX, y: y - padY, width: width + 2 * padX, height: height + 2 * padY };
}
