import { describe, expect, it } from "vitest";
import type { LearningMap, MapSubject } from "@shared/learning-map.js";
import { mapView, relatedKeys } from "./map-view.js";

function subject(overrides: Partial<MapSubject> & Pick<MapSubject, "name" | "state">): MapSubject {
  return {
    id: overrides.name,
    cycle: null,
    lessons: null,
    reading: null,
    concepts: 0,
    related: [],
    ...overrides,
  };
}

const MAP: LearningMap = {
  date: "2026-12-08",
  route: "计算机知识体系 v19",
  cycle: "C1",
  layers: [
    {
      name: "A 数学与理论基础",
      subjects: [
        subject({
          id: "programming-languages",
          name: "编程语言与编程范式",
          state: "now",
          cycle: "C1",
          lessons: { done: 3, total: 14 },
          concepts: 15,
        }),
        subject({
          id: "discrete-math",
          name: "离散数学",
          state: "now",
          cycle: "C1",
          lessons: { done: 5, total: 15 },
          concepts: 13,
          related: ["data-structures-algorithms", "computation-theory"],
        }),
        subject({
          id: "data-structures-algorithms",
          name: "数据结构与算法",
          state: "aux",
          cycle: "C1",
          reading: { done: 1, total: 14 },
          concepts: 3,
          related: ["discrete-math"],
        }),
        subject({
          id: null,
          name: "计算理论",
          state: "todo",
          cycle: "C3",
        }),
      ],
    },
    {
      name: "C 计算方法与交互",
      subjects: [
        subject({
          id: "ai-ml",
          name: "人工智能与机器学习",
          state: "off",
          concepts: 3,
        }),
      ],
    },
    {
      name: "未分层",
      subjects: [
        subject({
          id: null,
          name: "候选系统专项 1",
          state: "todo",
          cycle: "C12",
          concepts: 1,
        }),
      ],
    },
  ],
  counts: { subjects: 6, now: 2, aux: 1, concepts: 35 },
};

function nodeByName(view: ReturnType<typeof mapView>, name: string) {
  for (const lane of view.lanes) {
    const found = lane.nodes.find((node) => node.name === name);
    if (found !== undefined) return found;
  }
  throw new Error(`node not found: ${name}`);
}

describe("mapView", () => {
  it("摘要用路线、门数与统计", () => {
    expect(mapView(MAP).summary).toBe(
      "计算机知识体系 v19 · 6 门科目 · 在学 2 · 预读 1 · 知识点 35",
    );
  });

  it("在学主项：状态 + 课 + 知识点，进度按课算", () => {
    const node = nodeByName(mapView(MAP), "离散数学");
    expect(node.line).toBe("C1 主项 · 5/15 课 · 13 知识点");
    expect(node.progress).toBeCloseTo(5 / 15, 5);
    expect(node.clickable).toBe(true);
  });

  it("预读辅助：读节进度", () => {
    const node = nodeByName(mapView(MAP), "数据结构与算法");
    expect(node.line).toBe("C1 预读 · 1/14 节 · 3 知识点");
  });

  it("还没有页的科目：只有周期、不可点", () => {
    const node = nodeByName(mapView(MAP), "计算理论");
    expect(node.line).toBe("C3");
    expect(node.clickable).toBe(false);
    expect(node.key).toBe("name:计算理论");
  });

  it("路线外：没有进度", () => {
    const node = nodeByName(mapView(MAP), "人工智能与机器学习");
    expect(node.line).toBe("路线外 · 3 知识点");
    expect(node.progress).toBeNull();
  });
});

describe("relatedKeys", () => {
  it("选中科目的双向 related 节点加框，不含自己", () => {
    const view = mapView(MAP);
    const keys = relatedKeys(view, "discrete-math");
    expect(keys.has("data-structures-algorithms")).toBe(true);
    expect(keys.has("discrete-math")).toBe(false);
  });

  it("反向 related 也算", () => {
    const view = mapView(MAP);
    const keys = relatedKeys(view, "discrete-math");
    expect(keys.has("data-structures-algorithms")).toBe(true);
  });

  it("没选中时为空集", () => {
    const view = mapView(MAP);
    expect(relatedKeys(view, null).size).toBe(0);
  });
});
