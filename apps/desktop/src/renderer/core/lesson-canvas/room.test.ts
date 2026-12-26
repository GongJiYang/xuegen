import { describe, expect, it } from "vitest";
import { canvasRoom } from "./room.js";

describe("canvasRoom", () => {
  it("小于 990 算窄，目录收成按钮，不留 inset", () => {
    expect(canvasRoom(989, true)).toEqual({ narrow: true, inset: 0, tight: false });
    expect(canvasRoom(989, false)).toEqual({ narrow: true, inset: 0, tight: false });
  });

  it("990 目录开着时 inset 264 且紧，目录关着时不 tight", () => {
    expect(canvasRoom(990, true)).toEqual({ narrow: false, inset: 264, tight: true });
    expect(canvasRoom(990, false)).toEqual({ narrow: false, inset: 0, tight: false });
  });

  it("1220 目录开着时留 inset 但不 tight", () => {
    expect(canvasRoom(1220, true)).toEqual({ narrow: false, inset: 264, tight: false });
  });
});
