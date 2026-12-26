import { describe, expect, it } from "vitest";
import { endingMaxHeight } from "./ending-height.js";

describe("endingMaxHeight", () => {
  it("不等回答时和原来的高度一样：窄顶 48、宽顶 56，底离输入框 16", () => {
    expect(endingMaxHeight(434, 48, false)).toBe(370);
    expect(endingMaxHeight(434, 56, false)).toBe(362);
  });

  it("等回答时给确认框留出 160 和上下间隔", () => {
    expect(endingMaxHeight(434, 48, true)).toBe(202);
    expect(endingMaxHeight(434, 56, true)).toBe(194);
    expect(endingMaxHeight(100, 48, true)).toBe(0);
  });
});
