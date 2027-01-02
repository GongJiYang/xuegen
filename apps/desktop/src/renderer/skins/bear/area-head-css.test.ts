import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "skin.css"), "utf8");

describe("收起的领域行上的待答", () => {
  it("有待答时三个按钮的位置一直留着，鼠标停上去待答不挪", () => {
    expect(css).toMatch(/\.bear-side-area-head:has\(> \.bear-side-ask\) \.bear-side-area-actions \{ width:auto; \}/);
  });
  it("项数叠在留出的位置上，不占宽", () => {
    expect(css).toMatch(/\.bear-side-area-head:has\(> \.bear-side-ask\) \.bear-side-area-count \{ position:absolute; right:4px; \}/);
  });
});
