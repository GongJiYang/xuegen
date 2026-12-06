import { describe, expect, it } from "vitest";
import { mergeRanges, pagesLabel } from "./page-ranges.js";

describe("mergeRanges", () => {
  it("按起页排序，重叠或包含的段合并", () => {
    expect(
      mergeRanges([
        { from: 108, to: 130 },
        { from: 108, to: 121 },
        { from: 122, to: 130 },
      ]),
    ).toEqual([{ from: 108, to: 130 }]);
  });

  it("重叠的段取并集", () => {
    expect(
      mergeRanges([
        { from: 131, to: 139 },
        { from: 137, to: 138 },
      ]),
    ).toEqual([{ from: 131, to: 139 }]);
  });
});

describe("pagesLabel", () => {
  it("[108–130,108–121,122–130] → pp.108–130", () => {
    expect(
      pagesLabel([
        { from: 108, to: 130 },
        { from: 108, to: 121 },
        { from: 122, to: 130 },
      ]),
    ).toBe("pp.108–130");
  });

  it("[161–172,183–189,190–199] → pp.161–172、183–189、190–199（只第一段带 pp.）", () => {
    expect(
      pagesLabel([
        { from: 161, to: 172 },
        { from: 183, to: 189 },
        { from: 190, to: 199 },
      ]),
    ).toBe("pp.161–172、183–189、190–199");
  });

  it("[10–12,386,410] → pp.10–12、386、410（单页段写数字）", () => {
    expect(
      pagesLabel([
        { from: 10, to: 12 },
        { from: 386, to: 386 },
        { from: 410, to: 410 },
      ]),
    ).toBe("pp.10–12、386、410");
  });

  it("整串只有一个单页时写 p.386", () => {
    expect(pagesLabel([{ from: 386, to: 386 }])).toBe("p.386");
  });

  it("空段返回空串", () => {
    expect(pagesLabel([])).toBe("");
  });
});
