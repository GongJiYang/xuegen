import { describe, expect, it } from "vitest";
import { toPdfRange, toPrintedRange } from "./book-pages.js";

describe("book page conversion", () => {
  it("adds page_offset to get PDF pages and subtracts it to get printed pages", () => {
    expect(toPdfRange({ from: 1, to: 159 }, 23)).toEqual({ from: 24, to: 182 });
    expect(toPdfRange({ from: 258, to: 274 }, 23)).toEqual({ from: 281, to: 297 });
    expect(toPdfRange({ from: 1, to: 10 }, 0)).toEqual({ from: 1, to: 10 });
    expect(toPrintedRange({ from: 24, to: 182 }, 23)).toEqual({ from: 1, to: 159 });
    expect(toPrintedRange({ from: 281, to: 297 }, 23)).toEqual({ from: 258, to: 274 });
  });
});
