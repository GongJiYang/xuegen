// @vitest-environment node
import { describe, expect, it } from "vitest";
import { initialWindowSize } from "./window-size.js";

describe("initialWindowSize", () => {
  it("caps a large display at 1440×900", () => {
    expect(initialWindowSize({ width: 2560, height: 1415 })).toEqual({ width: 1440, height: 900 });
  });

  it("leaves a 96px width and 64px height margin on a mid display", () => {
    expect(initialWindowSize({ width: 1440, height: 875 })).toEqual({ width: 1344, height: 811 });
  });

  it("never goes below the 900×600 minimum", () => {
    expect(initialWindowSize({ width: 800, height: 500 })).toEqual({ width: 900, height: 600 });
  });
});
