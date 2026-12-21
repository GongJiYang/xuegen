import { describe, expect, it } from "vitest";
import {
  closePane,
  openPane,
  paneBoxes,
  paneKey,
  paneTitle,
  scrollToShow,
  type Pane,
  type PaneTarget,
} from "./stack.js";

const term = (name: string, subject: string | null = null): PaneTarget => ({
  kind: "term",
  term: name,
  subject,
});
const book = (from: number, to: number): PaneTarget => ({ kind: "book", from, to });
const card = (n: number): PaneTarget => ({ kind: "card", n });

describe("paneKey — 列的稳定标识", () => {
  it("术语、原书、卡片三种键", () => {
    expect(paneKey(term("空积"))).toBe("term::空积");
    expect(paneKey(term("群", "近世代数"))).toBe("term:近世代数:群");
    expect(paneKey(book(264, 265))).toBe("book:264-265");
    expect(paneKey(book(264, 264))).toBe("book:264-264");
    expect(paneKey(card(3))).toBe("card:3");
  });
});

describe("paneTitle — 列标题", () => {
  it("术语用术语本身，原书用页码文案，卡片用卡片标签", () => {
    expect(paneTitle(term("单位元"))).toBe("单位元");
    expect(paneTitle(book(264, 264))).toBe("原书 · p.264");
    expect(paneTitle(book(264, 265))).toBe("原书 · pp.264–265");
    expect(paneTitle(card(3))).toBe("第 3 张");
  });
});

describe("openPane — 开列、替换右边、已开着就截过去", () => {
  it("从文章正文开第一列", () => {
    const next = openPane([], term("空积"), -1, "p:1");
    expect(next).toEqual([{ key: "term::空积", target: term("空积"), from: "p:1" }]);
  });

  it("在第 0 列点开第二列", () => {
    const first = openPane([], term("空积"), -1, "p:1");
    const next = openPane(first, term("单位元"), 0, "t:unit");
    expect(next.map((pane) => pane.key)).toEqual(["term::空积", "term::单位元"]);
    expect(next[1]?.from).toBe("t:unit");
  });

  it("在第 0 列再点另一个链接，原来的第 1 列被替换", () => {
    const stack = openPane(
      openPane(openPane([], term("空积"), -1, "p:1"), term("单位元"), 0, "t:unit"),
      term("环"),
      0,
      "t:ring",
    );
    expect(stack.map((pane) => pane.key)).toEqual(["term::空积", "term::环"]);
    expect(stack[1]?.from).toBe("t:ring");
  });

  it("在第 1 列点一个已经在第 0 列开着的目标，截到第 0 列", () => {
    const stack = openPane(
      openPane(openPane([], term("空积"), -1, "p:1"), term("单位元"), 0, "t:unit"),
      term("环"),
      1,
      "t:ring",
    );
    const next = openPane(stack, term("空积"), 1, "t:zero");
    expect(next.map((pane) => pane.key)).toEqual(["term::空积"]);
    expect(next[0]?.from).toBe("p:1");
  });

  it("从正文点一个已经开着的目标，替换全部列", () => {
    const stack = openPane(
      openPane(openPane([], term("空积"), -1, "p:1"), term("单位元"), 0, "t:unit"),
      term("环"),
      1,
      "t:ring",
    );
    const next = openPane(stack, term("单位元"), -1, "p:9");
    expect(next.map((pane) => pane.key)).toEqual(["term::单位元"]);
  });

  it("在新列点一个新目标就接在后面", () => {
    const stack = openPane(openPane([], term("空积"), -1, "p:1"), term("单位元"), 0, "t:unit");
    const next = openPane(stack, book(10, 12), 1, "b:10");
    expect(next.map((pane) => pane.key)).toEqual([
      "term::空积",
      "term::单位元",
      "book:10-12",
    ]);
  });
});

describe("closePane — 关掉这一列和右边", () => {
  it("关掉第 1 列，第 1 列和右边的都没了", () => {
    const stack: Pane[] = [
      { key: "term::甲", target: term("甲"), from: null },
      { key: "term::乙", target: term("乙"), from: "a" },
      { key: "card:3", target: card(3), from: "b" },
    ];
    expect(closePane(stack, 1).map((pane) => pane.key)).toEqual(["term::甲"]);
  });

  it("关掉第 0 列，整排清空；越界下标返回全部或清空", () => {
    const stack: Pane[] = [
      { key: "term::甲", target: term("甲"), from: null },
      { key: "term::乙", target: term("乙"), from: "a" },
    ];
    expect(closePane(stack, 0)).toEqual([]);
    expect(closePane(stack, 5)).toEqual(stack);
  });
});

describe("paneBoxes — 叠放位置与竖条判定", () => {
  it("3 列、viewport 900、scrollLeft 0，第 2 列只露出 60，变竖条", () => {
    const boxes = paneBoxes(3, 0, 900);
    expect(boxes).toEqual([
      { left: 0, visible: 420, spine: false },
      { left: 420, visible: 420, spine: false },
      { left: 840, visible: 60, spine: true },
    ]);
  });

  it("横向滚过去后左边各列叠成 40px 步进，露出不足 90 的变竖条", () => {
    const boxes = paneBoxes(3, 420, 900);
    expect(boxes[0]).toEqual({ left: 0, visible: 40, spine: true });
    expect(boxes[1]?.left).toBe(40);
    expect(boxes[2]?.left).toBe(420);
  });

  it("滚到最右（scrollLeft 360）第 0 列仍被压成竖条", () => {
    const boxes = paneBoxes(3, 360, 900);
    expect(boxes[0]?.left).toBe(0);
    expect(boxes[0]?.spine).toBe(true);
    expect(boxes[2]?.left).toBe(480);
  });

  it("空列与自定义参数", () => {
    expect(paneBoxes(0, 0, 900)).toEqual([]);
    expect(paneBoxes(2, 0, 500, 300, 30, 50)).toEqual([
      { left: 0, visible: 300, spine: false },
      { left: 300, visible: 200, spine: false },
    ]);
  });

  it("viewport 外的列 visible 夹到 0", () => {
    const boxes = paneBoxes(10, 0, 900);
    expect(boxes[9]?.visible).toBe(0);
    expect(boxes[9]?.spine).toBe(true);
  });
});

describe("scrollToShow — 让第 index 列完整露出", () => {
  it("按序号步进预留已叠宽度，并夹到最大可滚距离", () => {
    expect(scrollToShow(0, 5, 900)).toBe(0);
    expect(scrollToShow(1, 5, 900)).toBe(380);
    expect(scrollToShow(2, 3, 900)).toBe(360);
    expect(scrollToShow(4, 5, 900)).toBe(1200);
  });

  it("内容不够宽时夹到 0", () => {
    expect(scrollToShow(0, 1, 900)).toBe(0);
    expect(scrollToShow(1, 2, 1200)).toBe(0);
  });

  it("自定义宽度与步进", () => {
    expect(scrollToShow(2, 4, 600, 300, 30)).toBe(540);
    expect(scrollToShow(3, 4, 600, 300, 30)).toBe(600);
  });
});
