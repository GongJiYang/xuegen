import { describe, expect, it } from "vitest";
import { pagesLabel, toPdfRange, toPrintedRange } from "./book-pages.js";

describe("book page conversion", () => {
  it("adds page_offset to get PDF pages and subtracts it to get printed pages", () => {
    expect(toPdfRange({ from: 1, to: 159 }, 23)).toEqual({ from: 24, to: 182 });
    expect(toPdfRange({ from: 258, to: 274 }, 23)).toEqual({ from: 281, to: 297 });
    expect(toPdfRange({ from: 1, to: 10 }, 0)).toEqual({ from: 1, to: 10 });
    expect(toPrintedRange({ from: 24, to: 182 }, 23)).toEqual({ from: 1, to: 159 });
    expect(toPrintedRange({ from: 281, to: 297 }, 23)).toEqual({ from: 258, to: 274 });
  });

  it("writes printed PDF pages, falls back to PDF pages, and leaves other formats unchanged", () => {
    expect(pagesLabel({ format: "pdf", pageOffset: 23, range: { from: 281, to: 282 } })).toBe("原书 pp.258–259");
    expect(pagesLabel({ format: "pdf", pageOffset: 0, range: { from: 281, to: 282 } })).toBe("原书 pp.281–282");
    expect(pagesLabel({ format: "pdf", pageOffset: 23, range: { from: 281, to: 281 } })).toBe("原书 p.258");
    expect(pagesLabel({ format: "pdf", pageOffset: 0, range: { from: 5, to: 5 } })).toBe("原书 p.5");
    expect(pagesLabel({ format: "pdf", pageOffset: undefined, range: { from: 281, to: 282 } })).toBe("PDF pp.281–282");
    expect(pagesLabel({ format: "pdf", pageOffset: undefined, range: { from: 5, to: 5 } })).toBe("PDF p.5");
    expect(pagesLabel({ format: "pdf", pageOffset: 23, range: { from: 5, to: 5 } })).toBe("PDF p.5");
    expect(pagesLabel({ format: "pdf", pageOffset: 23, range: { from: 5, to: 6 } })).toBe("PDF pp.5–6");
    expect(pagesLabel({ format: "md", pageOffset: 23, range: { from: 12, to: 13 } })).toBe("原书 pp.12–13");
    expect(pagesLabel({ format: "epub", pageOffset: 23, range: { from: 3, to: 3 } })).toBe("原书 pp.3–3");
  });
});
