import { describe, expect, it } from "vitest";
import { screenshotArea } from "../src/index.js";

describe("screenshotArea", () => {
  it("adds 60% of the rect on each side", () => {
    expect(screenshotArea({ x: 300, y: 200, width: 200, height: 100 })).toEqual({
      x: 180,
      y: 140,
      width: 440,
      height: 220,
    });
  });

  it("keeps the padding between 48px and 280/220px", () => {
    expect(screenshotArea({ x: 0, y: 0, width: 10, height: 10 })).toEqual({ x: -48, y: -48, width: 106, height: 106 });
    expect(screenshotArea({ x: 0, y: 0, width: 1000, height: 1000 })).toEqual({
      x: -280,
      y: -220,
      width: 1560,
      height: 1440,
    });
  });
});
