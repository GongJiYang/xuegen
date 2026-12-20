import { describe, expect, it } from "vitest";
import { cardFromArgs } from "./lesson-card.js";

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    n: 1,
    title: "集合的定义",
    covers: ["1.1 集合与元素"],
    paragraphs: ["集合是一些对象的整体。"],
    terms: ["集合"],
    ...overrides,
  };
}

describe("cardFromArgs", () => {
  it("收下一张完整的卡", () => {
    const view = cardFromArgs({
      n: 3,
      title: "函数的复合",
      section: "§5.1",
      pages: { from: 12, to: 18 },
      covers: ["5.1 复合的定义", "5.1 记号 f∘g"],
      paragraphs: ["先讲复合的定义。", "再看一个例子：$f(g(x))$。"],
      check: "若 $f(x)=x+1$，$g(x)=2x$，那么 $f(g(1))$ 是多少？",
      terms: ["复合", "f∘g"],
    });
    expect(view).toEqual({
      n: 3,
      title: "函数的复合",
      section: "§5.1",
      pages: { from: 12, to: 18 },
      covers: ["5.1 复合的定义", "5.1 记号 f∘g"],
      paragraphs: ["先讲复合的定义。", "再看一个例子：$f(g(x))$。"],
      check: "若 $f(x)=x+1$，$g(x)=2x$，那么 $f(g(1))$ 是多少？",
      terms: ["复合", "f∘g"],
    });
  });

  it("section / pages / check 没有就不带字段", () => {
    const view = cardFromArgs(base());
    expect(view).toEqual({
      n: 1,
      title: "集合的定义",
      covers: ["1.1 集合与元素"],
      paragraphs: ["集合是一些对象的整体。"],
      terms: ["集合"],
    });
    expect(view !== null && "section" in view).toBe(false);
    expect(view !== null && "pages" in view).toBe(false);
    expect(view !== null && "check" in view).toBe(false);
  });

  it("n 不是 1..60 的整数时不成立", () => {
    for (const n of [0, 61, -1, 1.5, "1", null, undefined]) {
      expect(cardFromArgs(base({ n })), String(n)).toBeNull();
    }
    expect(cardFromArgs(base({ n: 60 }))?.n).toBe(60);
    expect(cardFromArgs(base({ n: 1 }))?.n).toBe(1);
  });

  it("title 为空时不成立", () => {
    expect(cardFromArgs(base({ title: "  " }))).toBeNull();
    expect(cardFromArgs(base({ title: 3 }))).toBeNull();
  });

  it("去掉空段后没有正文时不成立", () => {
    expect(cardFromArgs(base({ paragraphs: [] }))).toBeNull();
    expect(cardFromArgs(base({ paragraphs: ["", "  ", 7] }))).toBeNull();
    expect(cardFromArgs(base({ paragraphs: "一段" }))).toBeNull();
  });

  it("非对象入参不成立", () => {
    expect(cardFromArgs(null)).toBeNull();
    expect(cardFromArgs("lesson")).toBeNull();
    expect(cardFromArgs(42)).toBeNull();
    expect(cardFromArgs([])).toBeNull();
  });

  it("超长的字符串按上限截断加省略号", () => {
    const view = cardFromArgs(
      base({
        title: "题".repeat(70),
        section: "节".repeat(30),
        check: "查".repeat(250),
        covers: ["盖".repeat(90)],
        paragraphs: ["段".repeat(700)],
        terms: ["术".repeat(40)],
      }),
    );
    expect(view?.title).toBe(`${"题".repeat(60)}…`);
    expect(view?.section).toBe(`${"节".repeat(20)}…`);
    expect(view?.check).toBe(`${"查".repeat(200)}…`);
    expect(view?.covers[0]).toBe(`${"盖".repeat(80)}…`);
    expect(view?.paragraphs[0]).toBe(`${"段".repeat(600)}…`);
    expect(view?.terms[0]).toBe(`${"术".repeat(30)}…`);
  });

  it("段落超过 8 段只留前 8 段", () => {
    const paragraphs = Array.from({ length: 10 }, (_, index) => `第${index + 1}段`);
    const view = cardFromArgs(base({ paragraphs }));
    expect(view?.paragraphs).toEqual(paragraphs.slice(0, 8));
  });

  it("段落合计超过 3000 字时从最后一段往前截", () => {
    const paragraphs = Array.from({ length: 5 }, () => "甲".repeat(700));
    const view = cardFromArgs(base({ paragraphs }));
    expect(view?.paragraphs).toHaveLength(5);
    const lengths = (view?.paragraphs ?? []).map((paragraph) => [...paragraph].length);
    expect(lengths.slice(0, 4)).toEqual([601, 601, 601, 601]);
    expect(lengths[4]).toBe(596);
    expect(lengths.reduce((sum, length) => sum + length, 0)).toBe(3000);
    expect(view?.paragraphs[4]?.endsWith("…")).toBe(true);
  });

  it("段落刚好 3000 字时不截断", () => {
    const paragraphs = Array.from({ length: 5 }, () => "乙".repeat(600));
    const view = cardFromArgs(base({ paragraphs }));
    expect(view?.paragraphs).toEqual(paragraphs);
  });

  it("段落里的空段和非字符串被忽略", () => {
    const view = cardFromArgs(base({ paragraphs: ["", 3, "  ", "正文一", "正文二"] }));
    expect(view?.paragraphs).toEqual(["正文一", "正文二"]);
  });

  it("pages 不合法时只丢掉 pages，卡片照常成立", () => {
    const invalid: unknown[] = [
      { from: 0, to: 5 },
      { from: 1, to: 0 },
      { from: -3, to: 2 },
      { from: 1.5, to: 5 },
      { from: "1", to: "5" },
      { from: 9, to: 4 },
      { from: 10, to: 21 },
      "12-15",
      null,
    ];
    for (const pages of invalid) {
      const view = cardFromArgs(base({ pages }));
      expect(view, JSON.stringify(pages)).not.toBeNull();
      expect(view !== null && "pages" in view, JSON.stringify(pages)).toBe(false);
    }
    expect(cardFromArgs(base({ pages: { from: 10, to: 19 } }))?.pages).toEqual({ from: 10, to: 19 });
    expect(cardFromArgs(base({ pages: { from: 7, to: 7 } }))?.pages).toEqual({ from: 7, to: 7 });
  });

  it("covers / terms 去空、去重、截到 8 个", () => {
    const covers = ["", "  ", 5, "一", "一", ...Array.from({ length: 10 }, (_, index) => `条目${index}`)];
    const terms = ["", "甲", "甲", ...Array.from({ length: 10 }, (_, index) => `术语${index}`)];
    const view = cardFromArgs(base({ covers, terms }));
    expect(view?.covers).toEqual(["一", ...Array.from({ length: 7 }, (_, index) => `条目${index}`)]);
    expect(view?.terms).toEqual(["甲", ...Array.from({ length: 7 }, (_, index) => `术语${index}`)]);
    expect(cardFromArgs(base({ covers: "一条", terms: 5 }))?.covers).toEqual([]);
    expect(cardFromArgs(base({ covers: "一条", terms: 5 }))?.terms).toEqual([]);
  });

  it("空的 section / check 不带字段", () => {
    const view = cardFromArgs(base({ section: "   ", check: "" }));
    expect(view !== null && "section" in view).toBe(false);
    expect(view !== null && "check" in view).toBe(false);
  });

  it("total 是 n..60 的整数时带上", () => {
    expect(cardFromArgs(base({ n: 1, total: 1 }))?.total).toBe(1);
    expect(cardFromArgs(base({ n: 4, total: 11 }))?.total).toBe(11);
    expect(cardFromArgs(base({ n: 60, total: 60 }))?.total).toBe(60);
  });

  it("total 小于 n 时不带，卡片照常成立", () => {
    const view = cardFromArgs(base({ n: 5, total: 4 }));
    expect(view).not.toBeNull();
    expect(view !== null && "total" in view).toBe(false);
  });

  it("total 不是整数时不带，卡片照常成立", () => {
    for (const total of [4.5, "5", null, true]) {
      const view = cardFromArgs(base({ n: 2, total }));
      expect(view, String(total)).not.toBeNull();
      expect(view !== null && "total" in view, String(total)).toBe(false);
    }
  });

  it("total 超过 60 时不带，卡片照常成立", () => {
    const view = cardFromArgs(base({ n: 2, total: 61 }));
    expect(view).not.toBeNull();
    expect(view !== null && "total" in view).toBe(false);
  });
});

describe("cardFromArgs — pages 跨度按页数算（#555 2/7）", () => {
  it("41–50 共 10 页保留", () => {
    const view = cardFromArgs(base({ pages: { from: 41, to: 50 } }));
    expect(view?.pages).toEqual({ from: 41, to: 50 });
  });

  it("41–51 共 11 页丢掉", () => {
    const view = cardFromArgs(base({ pages: { from: 41, to: 51 } }));
    expect(view).not.toBeNull();
    expect(view !== null && "pages" in view).toBe(false);
  });
});
