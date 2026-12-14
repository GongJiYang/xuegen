import { describe, expect, it } from "vitest";
import type { LearningMap, MapSubject } from "@shared/learning-map.js";
import { mapView, mergePlaceholders, relatedKeys, type MapNodeView } from "./map-view.js";
import { mapStrings } from "./strings.js";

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

function placeholder(overrides: Partial<MapNodeView> & Pick<MapNodeView, "name" | "state" | "tag">): MapNodeView {
  return {
    key: `name:${overrides.name}`,
    id: null,
    line: overrides.tag,
    progress: null,
    related: [],
    clickable: false,
    ...overrides,
  };
}

const PLACEHOLDERS: LearningMap = {
  date: "2026-12-08",
  route: "计算机知识体系 v19",
  cycle: "C12",
  layers: [
    {
      name: "D 工程与职业能力",
      subjects: [
        subject({ id: "software-engineering", name: "软件工程", state: "todo", cycle: "C12" }),
      ],
    },
    {
      name: "未分层",
      subjects: [
        subject({ id: null, name: "候选系统专项 1", state: "todo", cycle: "C12" }),
        subject({ id: null, name: "候选系统专项 2", state: "todo", cycle: "C12" }),
      ],
    },
  ],
  counts: { subjects: 3, now: 0, aux: 0, concepts: 0 },
};

const CYCLE_MAP: LearningMap = {
  date: "2026-12-08",
  route: "计算机知识体系 v19",
  cycle: "C1",
  layers: [
    {
      name: "A 数学与理论基础",
      subjects: [
        subject({ id: "one", name: "甲", state: "now", cycle: "C2" }),
        subject({ id: "two", name: "乙", state: "aux", cycle: "C3" }),
        subject({ id: "three", name: "丙", state: "todo", cycle: "C5" }),
        subject({ id: "four", name: "丁", state: "off" }),
      ],
    },
  ],
  counts: { subjects: 4, now: 1, aux: 1, concepts: 0 },
};

const MANY_NOW: LearningMap = {
  date: "2026-12-08",
  route: "计算机知识体系 v19",
  cycle: "C1",
  layers: [
    {
      name: "A 数学与理论基础",
      subjects: [
        subject({ id: "a", name: "甲", state: "now", cycle: "C1" }),
        subject({ id: "b", name: "乙", state: "now", cycle: "C1" }),
        subject({ id: "c", name: "丙", state: "now", cycle: "C1" }),
        subject({ id: "d", name: "丁", state: "aux", cycle: "C1" }),
        subject({ id: "e", name: "戊", state: "aux", cycle: "C1" }),
      ],
    },
  ],
  counts: { subjects: 5, now: 3, aux: 2, concepts: 0 },
};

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

  it("每列带门数", () => {
    const view = mapView(MAP);
    expect(view.lanes.map((lane) => [lane.name, lane.count])).toEqual([
      ["A 数学与理论基础", 4],
      ["C 计算方法与交互", 1],
      ["未分层", 1],
    ]);
  });
});

describe("mapView 现在", () => {
  it("主项在前、预读在后", () => {
    const view = mapView(MAP);
    expect(view.now.map((node) => node.name)).toEqual([
      "编程语言与编程范式",
      "离散数学",
      "数据结构与算法",
    ]);
  });

  it("最多 4 张", () => {
    const view = mapView(MANY_NOW);
    expect(view.now.map((node) => node.name)).toEqual(["甲", "乙", "丙", "丁"]);
  });

  it("没有在学和预读时为空", () => {
    expect(mapView(PLACEHOLDERS).now).toEqual([]);
  });
});

describe("mapView 周期", () => {
  it("在学、预读用当前周期", () => {
    const view = mapView(CYCLE_MAP);
    expect(nodeByName(view, "甲").tag).toBe("C1");
    expect(nodeByName(view, "乙").tag).toBe("C1");
  });

  it("还没开始用自己的周期", () => {
    expect(nodeByName(mapView(CYCLE_MAP), "丙").tag).toBe("C5");
    expect(nodeByName(mapView(MAP), "计算理论").tag).toBe("C3");
  });

  it("路线外写「路线外」", () => {
    expect(nodeByName(mapView(CYCLE_MAP), "丁").tag).toBe(mapStrings.offRoute);
    expect(nodeByName(mapView(MAP), "人工智能与机器学习").tag).toBe("路线外");
  });
});

describe("mergePlaceholders", () => {
  it("同前缀、同周期、还没开始的几门合成一门", () => {
    const merged = mergePlaceholders([
      placeholder({ name: "候选系统专项 1", state: "todo", tag: "C12" }),
      placeholder({ name: "候选系统专项 2", state: "todo", tag: "C12" }),
      placeholder({ name: "候选系统专项 3", state: "todo", tag: "C13" }),
    ]);
    expect(merged.map((node) => node.name)).toEqual(["C12 再选 2 门专项", "候选系统专项 3"]);
    expect(merged[0]?.clickable).toBe(false);
    expect(merged[0]?.tag).toBe("C12");
  });

  it("只有一门时不动", () => {
    const nodes = [placeholder({ name: "候选系统专项 1", state: "todo", tag: "C12" })];
    expect(mergePlaceholders(nodes)).toEqual(nodes);
  });

  it("在学的不合并", () => {
    const nodes = [
      placeholder({ name: "候选系统专项 1", state: "now", tag: "C12" }),
      placeholder({ name: "候选系统专项 2", state: "now", tag: "C12" }),
    ];
    expect(mergePlaceholders(nodes)).toEqual(nodes);
  });
});

describe("mapView 候选专项", () => {
  it("合并后放进 D 列，未分层整列不出", () => {
    const view = mapView(PLACEHOLDERS);
    expect(view.lanes.map((lane) => lane.name)).toEqual(["D 工程与职业能力"]);
    expect(view.lanes[0]?.count).toBe(2);
    const pick = view.lanes[0]?.nodes[1];
    expect(pick?.name).toBe("C12 再选 2 门专项");
    expect(pick?.tag).toBe("C12");
    expect(pick?.id).toBeNull();
    expect(pick?.clickable).toBe(false);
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
