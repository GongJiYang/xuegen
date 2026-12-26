import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasSeenEnd, markEndSeen, readEndSeen } from "./end-seen.js";

const KEY = "xuegen.canvas.endSeen";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("end-seen", () => {
  it("records ids in order and keeps only the latest 50", () => {
    for (let index = 0; index < 55; index += 1) markEndSeen(`m${index}`);
    const seen = readEndSeen();
    expect(seen).toHaveLength(50);
    expect(seen[0]).toBe("m5");
    expect(seen[49]).toBe("m54");
    expect(hasSeenEnd("m54")).toBe(true);
    expect(hasSeenEnd("m0")).toBe(false);
  });

  it("ignores broken JSON and non-string entries", () => {
    window.localStorage.setItem(KEY, "{");
    expect(readEndSeen()).toEqual([]);
    window.localStorage.setItem(KEY, JSON.stringify([1, "a", null, "b"]));
    expect(readEndSeen()).toEqual(["a", "b"]);
  });

  it("does not throw when localStorage reads or writes fail", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readEndSeen()).toEqual([]);
    expect(hasSeenEnd("m1")).toBe(false);
    expect(() => markEndSeen("m1")).not.toThrow();
  });
});
