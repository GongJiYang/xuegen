import { describe, expect, it } from "vitest";
import { finishReveal, nextReveal, safeCut } from "./smooth-text.js";

describe("nextReveal", () => {
  it("reveals at the 50 chars/s baseline when the backlog is small", () => {
    expect(nextReveal(0, 50, 1000)).toBeCloseTo(50, 5);
    expect(nextReveal(10, 40, 200)).toBeCloseTo(20, 5);
  });

  it("catches up a 300-character backlog within 1.5 seconds", () => {
    expect(nextReveal(0, 300, 1500)).toBeCloseTo(300, 5);
  });

  it("never overshoots the target", () => {
    expect(nextReveal(0, 10, 1500)).toBe(10);
    expect(nextReveal(9, 10, 5000)).toBe(10);
  });

  it("returns shown unchanged for a non-positive dt", () => {
    expect(nextReveal(7, 100, 0)).toBe(7);
    expect(nextReveal(7, 100, -16)).toBe(7);
  });

  it("does not go backwards when the target shrinks", () => {
    expect(nextReveal(80, 40, 16)).toBe(40);
  });
});

describe("finishReveal", () => {
  it("catches up a 300-character tail in about half a second", () => {
    expect(finishReveal(0, 300, 500)).toBeCloseTo(300, 5);
    expect(finishReveal(0, 300, 250)).toBeCloseTo(150, 5);
  });

  it("keeps a 200 chars/s floor for a small tail", () => {
    expect(finishReveal(0, 10, 500)).toBe(10);
    expect(finishReveal(0, 100, 100)).toBeCloseTo(20, 5);
  });

  it("never overshoots the target", () => {
    expect(finishReveal(290, 300, 5000)).toBe(300);
    expect(finishReveal(0, 3, 1500)).toBe(3);
  });

  it("returns shown unchanged for a non-positive dt", () => {
    expect(finishReveal(7, 100, 0)).toBe(7);
    expect(finishReveal(7, 100, -16)).toBe(7);
  });

  it("does not go backwards when the target shrinks", () => {
    expect(finishReveal(80, 40, 16)).toBe(40);
  });
});

describe("safeCut", () => {
  it("returns the first n code units", () => {
    expect(safeCut("abcdef", 3)).toBe("abc");
  });

  it("does not split a surrogate pair", () => {
    expect(safeCut("a😀b", 2)).toBe("a");
    expect(safeCut("a😀b", 3)).toBe("a😀");
  });

  it("floors a fractional cut", () => {
    expect(safeCut("abcdef", 3.9)).toBe("abc");
  });

  it("clamps at the string bounds", () => {
    expect(safeCut("abc", -1)).toBe("");
    expect(safeCut("abc", 99)).toBe("abc");
  });
});
