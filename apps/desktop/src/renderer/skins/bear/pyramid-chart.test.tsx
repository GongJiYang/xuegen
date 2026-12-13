import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { PyramidChart } from "./pyramid-chart.js";

afterEach(cleanup);

const TREE: PyramidTree = {
  root: {
    key: "root",
    label: "离散数学",
    level: 0,
    state: "root",
    children: [
      {
        key: "ch-Ch1 命题",
        label: "Ch1 命题",
        level: 1,
        state: "done",
        children: [
          {
            key: "sec-§1.2 集合",
            label: "§1.2 集合",
            level: 2,
            state: "done",
            children: [
              { key: "c-concepts/010-subset.md", label: "子集", level: 3, state: "done", children: [] },
              { key: "c-concepts/020-power.md", label: "幂集", level: 3, state: "now", children: [] },
            ],
          },
        ],
      },
      { key: "ch-Ch2 复合命题", label: "Ch2 复合命题", level: 1, state: "todo", children: [] },
    ],
  },
  lessonsDone: 2,
  concepts: 2,
  todaySections: 1,
  summary: "学到哪了 · 离散数学 · 学过 2 课 · 2 个知识点 · 今天 +1 节",
};

const LABELS = ["离散数学", "Ch1 命题", "§1.2 集合", "子集", "幂集", "Ch2 复合命题"];

function draw(tree: PyramidTree = TREE): HTMLElement {
  const { container } = render(<PyramidChart tree={tree} />);
  const svg = container.querySelector("svg.bear-pyr");
  if (svg === null) throw new Error("no chart");
  return container;
}

describe("PyramidChart", () => {
  it("每个节点一个文字，文字和层级名对得上", () => {
    const container = draw();
    const texts = [...container.querySelectorAll("text.bear-pyr-t")].map((item) => item.textContent);
    expect(texts).toEqual(LABELS);
    const levels = [...container.querySelectorAll("text.bear-pyr-level")].map((item) => item.textContent);
    expect(levels).toEqual([...pyramidStrings.levels]);
  });

  it("图有摘要作说明，宽度按布局撑开", () => {
    const container = draw();
    const svg = container.querySelector("svg.bear-pyr");
    expect(svg?.getAttribute("aria-label")).toBe(TREE.summary);
    expect(svg?.getAttribute("role")).toBe("img");
    expect(Number(svg?.getAttribute("width"))).toBeGreaterThan(0);
  });

  it("今天的新知识点下面写「今天」", () => {
    const container = draw();
    const tags = [...container.querySelectorAll("text.bear-pyr-tag")];
    expect(tags).toHaveLength(1);
    expect(tags[0]?.textContent).toBe(pyramidStrings.todayTag);
  });

  it("没学的节点用没学的描边，连线用虚线", () => {
    const container = draw();
    const todo = [...container.querySelectorAll("path.bear-pyr-s-todo")];
    expect(todo.length).toBeGreaterThan(0);
    expect(todo[0]?.getAttribute("d")).toBeTruthy();
    const dashed = [...container.querySelectorAll("path.bear-pyr-s-edge")].filter(
      (path) => path.getAttribute("stroke-dasharray") !== null,
    );
    expect(dashed).toHaveLength(1);
  });

  it("同一棵树画两次一模一样", () => {
    const first = draw().innerHTML;
    const second = draw().innerHTML;
    expect(second).toBe(first);
  });
});
