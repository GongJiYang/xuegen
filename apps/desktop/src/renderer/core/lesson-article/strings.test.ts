import { describe, expect, it } from "vitest";
import { articleStrings } from "./strings.js";

describe("articleStrings — 文章式上课的文案", () => {
  it("页码区间同页用 p.、跨页用 pp.", () => {
    expect(articleStrings.pages(264, 264)).toBe("原书 p.264");
    expect(articleStrings.pages(264, 265)).toBe("原书 pp.264–265");
  });

  it("更早的卡、存疑数与提问数带数字", () => {
    expect(articleStrings.earlier(2)).toBe("前 2 张");
    expect(articleStrings.reviewDoubt(1)).toBe("1 处存疑");
    expect(articleStrings.asked(3)).toBe("问 3");
  });

  it("卡片标签带张数", () => {
    expect(articleStrings.cardLabel(2)).toBe("第 2 张");
  });

  it("下一张提示语与学习文章标签", () => {
    expect(articleStrings.nextPrompt).toBe("下一张");
    expect(articleStrings.label).toBe("学习文章");
  });
});
