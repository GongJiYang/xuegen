import { describe, expect, it } from "vitest";
import { mindMapView, type MapCard } from "./mind-map.js";
import { CONCEPTS, structureFixture } from "./structure-fixture.js";

const ALL = { filter: "all" as const, showDeps: false };

function labels(cards: MapCard[]): string[] {
  return cards.map((card) => card.label);
}

describe("mindMapView", () => {
  it("默认聚焦今天那章，其余章变暗，末尾连续没学的章合成一张", () => {
    const view = mindMapView(structureFixture(), ALL);
    expect(view.root.label).toBe("离散数学");
    expect(view.root.sub).toBe("Epp, 5th ed · 学过 4 课");
    expect(view.focusChapter).toBe("Ch4");
    expect(labels(view.columns[0]!)).toEqual([
      "Ch1 数学语言",
      "Ch2 复合命题逻辑",
      "Ch3 量化命题",
      "Ch4 证明方法",
      "Ch5–Ch10 未学",
    ]);
    const chapters = view.columns[0]!;
    expect(chapters[0]!.dim).toBe(true);
    expect(chapters[3]!.dim).toBe(false);
    expect(chapters[4]).toMatchObject({ state: "todo", sub: null, dim: true });
    expect(chapters[0]!.sub).toBe("1 节 · 1 知识点");
    expect(chapters[1]!.sub).toBe("1 节 · 2 知识点");
    expect(chapters[3]!.sub).toBe("今天 D7");
  });

  it("只展开聚焦那章：节一列只有今天这章，默认停在第一个今天要讲的节", () => {
    const view = mindMapView(structureFixture(), ALL);
    expect(labels(view.columns[1]!)).toEqual([
      "§4.1 直接证明",
      "今天要讲",
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
    ]);
    expect(view.columns[1]![1]!.chips).toEqual(["分情况证明", "反证与逆否"]);
    expect(labels(view.columns[2]!)).toEqual(["分情况证明"]);
    expect(view.columns[2]![0]).toMatchObject({
      state: "now",
      path: CONCEPTS.cases,
      chips: ["商余定理", "分类讨论"],
    });
  });

  it("now 节的 chips 用 plan，全部有 plan 时不出「今天要讲」", () => {
    const data = structureFixture();
    data.chapters[3]!.sections[1]!.plan = ["商余定理", "分类讨论"];
    const view = mindMapView(data, ALL);
    expect(labels(view.columns[1]!)).toEqual([
      "§4.1 直接证明",
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
    ]);
    expect(view.columns[1]![1]!.chips).toEqual(["商余定理", "分类讨论"]);
  });

  it("术语最多 6 个，多了第 6 个写 +n", () => {
    const view = mindMapView(structureFixture(), {
      ...ALL,
      focusChapter: "Ch3",
      focusSection: "§3.1",
      selected: CONCEPTS.predicates,
    });
    const card = view.columns[2]![0]!;
    expect(card.label).toBe("谓词与量词");
    expect(card.chips).toEqual(["谓词", "定义域", "真值集合", "全称量词", "反例", "+2"]);
    expect(card.selected).toBe(true);
    expect(view.columns[0]![2]!.selected).toBe(true);
    expect(view.columns[1]![0]!.selected).toBe(true);
  });

  it("指定聚焦节时列 3 换成那一节的知识点", () => {
    const view = mindMapView(structureFixture(), { ...ALL, focusSection: "§4.6" });
    expect(labels(view.columns[2]!)).toEqual(["反证与逆否"]);
    expect(view.columns[2]![0]!.chips).toEqual(["逆否证明", "反证法"]);
  });

  it("filter=done 只留学过的章、节、知识点", () => {
    const view = mindMapView(structureFixture(), { ...ALL, filter: "done" });
    expect(labels(view.columns[0]!)).toEqual(["Ch1 数学语言", "Ch2 复合命题逻辑", "Ch3 量化命题"]);
    expect(view.focusChapter).toBe("Ch3");
    expect(labels(view.columns[1]!)).toEqual(["§3.1 谓词与量词"]);
    expect(labels(view.columns[2]!)).toEqual(["谓词与量词"]);
    expect(view.columns[0]![0]!.dim).toBe(true);
    expect(view.columns[0]![2]!.dim).toBe(false);
  });

  it("filter=today 只留今天那章、今天那几节，列 3 换成要用到的旧知识", () => {
    const view = mindMapView(structureFixture(), { ...ALL, filter: "today" });
    expect(labels(view.columns[0]!)).toEqual(["Ch4 证明方法"]);
    expect(view.focusChapter).toBe("Ch4");
    expect(labels(view.columns[1]!)).toEqual(["今天要讲", "§4.5 分情况证明", "§4.6 反证与逆否"]);
    expect(labels(view.columns[2]!)).toEqual(["复合命题逻辑 · 逆否", "证明方法"]);
    expect(view.columns[2]![0]).toMatchObject({ state: "done", path: CONCEPTS.compound });
  });

  it("依赖只连列 3 里都有的知识点", () => {
    const view = mindMapView(structureFixture(), {
      ...ALL,
      focusSection: null,
      showDeps: true,
    });
    expect(labels(view.columns[2]!)).toEqual(["证明方法", "分情况证明", "反证与逆否"]);
    expect(view.deps).toEqual([
      { from: `c-${CONCEPTS.cases}`, to: `c-${CONCEPTS.direct}` },
    ]);
  });

  it("关掉依赖时 deps 为空", () => {
    const view = mindMapView(structureFixture(), { ...ALL, focusSection: null });
    expect(view.deps).toEqual([]);
  });

  it("选中的知识点把整条路径点亮", () => {
    const view = mindMapView(structureFixture(), { ...ALL, selected: CONCEPTS.cases });
    expect(view.columns[2]![0]!.selected).toBe(true);
    expect(view.columns[1]![2]!.selected).toBe(true);
    expect(view.columns[1]![3]!.selected).toBe(false);
    expect(view.columns[0]![3]!.selected).toBe(true);
  });

  it("连线从根到章、聚焦章到节、选中节到知识点", () => {
    const view = mindMapView(structureFixture(), ALL);
    expect(view.edges).toContainEqual({ from: "root", to: "ch-Ch4" });
    expect(view.edges).toContainEqual({ from: "ch-Ch4", to: "sec-Ch4-§4.5" });
    expect(view.edges).toContainEqual({ from: "sec-Ch4-§4.5", to: `c-${CONCEPTS.cases}` });
    expect(view.edges).toHaveLength(9);
  });
});
