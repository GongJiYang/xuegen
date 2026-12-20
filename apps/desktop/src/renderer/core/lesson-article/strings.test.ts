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

  it("小题框的文案", () => {
    expect(articleStrings.reportLabel).toBe("学习卡小题");
    expect(articleStrings.answerPlaceholder).toBe("写你的答案");
    expect(articleStrings.hint).toBe("提示");
    expect(articleStrings.skip).toBe("跳过");
    expect(articleStrings.submit).toBe("交");
    expect(articleStrings.grading).toBe("在批改…");
    expect(articleStrings.verdict.right).toBe("对");
    expect(articleStrings.verdict.partial).toBe("部分对");
    expect(articleStrings.verdict.wrong).toBe("没对");
    expect(articleStrings.skipped).toBe("跳过了");
    expect(articleStrings.retry).toBe("再交一次");
  });

  it("进度文字与目录抽屉文案", () => {
    expect(articleStrings.progress(4, 11)).toBe("第 4 / 11 张");
    expect(articleStrings.toc).toBe("目录");
    expect(articleStrings.tocOpening).toBe("开场");
    expect(articleStrings.tocCards).toBe("今天的卡");
    expect(articleStrings.close).toBe("关闭");
  });

  it("审核与按原书改的文案", () => {
    expect(articleStrings.fixPrompt(2, [{ claim: "甲", book: "乙", fix: "丙" }])).toBe(
      "第 2 张学习卡对照原书有存疑，请按原书改：\n- 卡里写「甲」，原书：乙；建议：丙\n只改这些句子，重新交第 2 张（n 不变），别的卡不动。",
    );
    expect(articleStrings.fixLabel(2)).toBe("按原书改第 2 张");
    expect(articleStrings.fix).toBe("按原书改这张卡");
    expect(articleStrings.keep).toBe("我看过了，卡片没错");
    expect(articleStrings.doubtTitle).toBe("对不上");
    expect(articleStrings.bookSays).toBe("原书");
    expect(articleStrings.suggest).toBe("建议");
    expect(articleStrings.reviewFailed).toBe("没对照成");
    expect(articleStrings.fixing).toBe("在按原书改…");
  });

  it("叠放列的文案", () => {
    expect(articleStrings.bookPane(264, 264)).toBe("原书 · p.264");
    expect(articleStrings.bookPane(264, 265)).toBe("原书 · pp.264–265");
    expect(articleStrings.backlinks).toBe("链接到这里");
    expect(articleStrings.closePane).toBe("关掉这一列");
    expect(articleStrings.closeAll).toBe("关掉右边");
    expect(articleStrings.noBacklinks).toBe("今天的卡里还没有别处提到它");
    expect(articleStrings.noPage).toBe("库里还没有这个概念页，收课时会补写");
    expect(articleStrings.loading).toBe("在读…");
  });

  it("段落提问的文案", () => {
    expect(articleStrings.askHint).toBe("问 ⌘↵");
    expect(articleStrings.askPlaceholder).toBe("这一段哪里不懂？");
    expect(articleStrings.askSend).toBe("问");
    expect(articleStrings.followPlaceholder).toBe("接着问");
    expect(articleStrings.collapse).toBe("收起");
    expect(articleStrings.paragraphLabel(2)).toBe("第 2 段");
    expect(articleStrings.askError("超时")).toBe("没问成：超时");
  });
});
