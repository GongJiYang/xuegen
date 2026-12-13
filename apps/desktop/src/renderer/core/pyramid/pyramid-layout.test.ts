import { describe, expect, it } from "vitest";
import { LEVEL_H, LEVEL_Y, layoutPyramid } from "./pyramid-layout.js";
import type { PyramidNode, PyramidState } from "./pyramid-tree.js";

const measure = (label: string): number => label.length * 12;

function node(
  key: string,
  label: string,
  level: 0 | 1 | 2 | 3,
  state: PyramidState,
  children: PyramidNode[] = [],
): PyramidNode {
  return { key, label, level, state, children };
}

const TREE = node("root", "离散数学", 0, "root", [
  node("ch-Ch1 命题", "Ch1 命题", 1, "done", [
    node("sec-§1.2 集合", "§1.2 集合", 2, "done", [
      node("c-concepts/010-subset.md", "子集", 3, "done"),
      node("c-concepts/020-power.md", "幂集", 3, "done"),
    ]),
  ]),
  node("ch-Ch2 复合命题", "Ch2 复合命题", 1, "now", [
    node("sec-§2.1 逻辑等价", "§2.1 逻辑等价", 2, "now", [
      node("c-concepts/030-demorgan.md", "德摩根律", 3, "done"),
    ]),
  ]),
  node("rest", "Ch3–Ch10 未学", 1, "todo"),
]);

const layout = layoutPyramid(TREE, measure);
const byKey = new Map(layout.nodes.map((item) => [item.node.key, item]));

function laid(key: string) {
  const found = byKey.get(key);
  if (found === undefined) throw new Error(`没有 ${key}`);
  return found;
}

function childrenOf(item: PyramidNode): PyramidNode[] {
  return item.children;
}

describe("layoutPyramid：层级常量", () => {
  it("四层各有 y 与 h", () => {
    expect(LEVEL_Y).toEqual([16, 96, 172, 246]);
    expect(LEVEL_H).toEqual([38, 32, 30, 26]);
  });
});

describe("layoutPyramid：位置", () => {
  it("每个节点的 y / h 按层取常量", () => {
    for (const item of layout.nodes) {
      expect(item.y).toBe(LEVEL_Y[item.node.level]);
      expect(item.h).toBe(LEVEL_H[item.node.level]);
    }
  });

  it("根在自己子树里居中，左右各留 60", () => {
    const root = laid("root");
    expect(root.x + root.w / 2).toBeCloseTo(60 + (layout.width - 120) / 2, 5);
  });

  it("所有节点都在 60 到 width − 60 之间", () => {
    for (const item of layout.nodes) {
      expect(item.x).toBeGreaterThanOrEqual(60);
      expect(item.x + item.w).toBeLessThanOrEqual(layout.width - 60);
    }
  });

  it("相邻的兄弟节点不重叠", () => {
    const parents = [TREE, ...TREE.children, ...TREE.children.flatMap(childrenOf)];
    for (const parent of parents) {
      const kids = parent.children.map((child) => laid(child.key));
      for (let index = 1; index < kids.length; index += 1) {
        expect(kids[index - 1]!.x + kids[index - 1]!.w).toBeLessThanOrEqual(kids[index]!.x);
      }
    }
  });

  it("知识点层最窄 64，其余层最窄 66", () => {
    expect(laid("c-concepts/010-subset.md").w).toBe(64);
    expect(laid("c-concepts/030-demorgan.md").w).toBe(68);
    expect(laid("rest").w).toBe(154);
  });

  it("宽 = 根子树宽 + 120，有知识点层时高 300", () => {
    expect(layout.width).toBe(562);
    expect(layout.height).toBe(300);
  });

  it("没有知识点层时高度按最深层收", () => {
    const shallow = node("root", "离散数学", 0, "root", [
      node("rest", "Ch1–Ch9 未学", 1, "todo"),
    ]);
    const flat = layoutPyramid(shallow, measure);
    expect(flat.width).toBe(262);
    expect(flat.height).toBe(LEVEL_Y[1]! + LEVEL_H[1]! + 30);
  });
});

describe("layoutPyramid：边", () => {
  it("父节点底边中点连子节点顶边中点", () => {
    expect(layout.edges).toHaveLength(layout.nodes.length - 1);
    for (const edge of layout.edges) {
      const from = laid(edge.from);
      const to = laid(edge.to);
      expect(edge.y1).toBe(from.y + from.h);
      expect(edge.x1).toBeCloseTo(from.x + from.w / 2, 5);
      expect(edge.y2).toBe(to.y);
      expect(edge.x2).toBeCloseTo(to.x + to.w / 2, 5);
    }
  });

  it("没学的子节点用虚线", () => {
    const rest = layout.edges.find((edge) => edge.to === "rest")!;
    const ch1 = layout.edges.find((edge) => edge.to === "ch-Ch1 命题")!;
    expect(rest.dashed).toBe(true);
    expect(ch1.dashed).toBe(false);
  });
});

describe("layoutPyramid：确定性", () => {
  it("同一输入两次调用结果完全相同", () => {
    expect(layoutPyramid(TREE, measure)).toEqual(layoutPyramid(TREE, measure));
  });

  it("节点按前序排列", () => {
    expect(layout.nodes.map((item) => item.node.key)).toEqual([
      "root",
      "ch-Ch1 命题",
      "sec-§1.2 集合",
      "c-concepts/010-subset.md",
      "c-concepts/020-power.md",
      "ch-Ch2 复合命题",
      "sec-§2.1 逻辑等价",
      "c-concepts/030-demorgan.md",
      "rest",
    ]);
  });
});
