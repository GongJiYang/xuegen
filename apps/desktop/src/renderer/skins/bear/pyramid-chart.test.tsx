import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { PyramidChart } from "./pyramid-chart.js";

class SizedObserver {
  static instances: SizedObserver[] = [];
  constructor(private readonly callback: ResizeObserverCallback) {
    SizedObserver.instances.push(this);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): ResizeObserverEntry[] {
    return [];
  }
  static report(width: number): void {
    for (const observer of SizedObserver.instances) {
      observer.callback(
        [{ contentRect: { width } } as ResizeObserverEntry],
        observer as unknown as ResizeObserver,
      );
    }
  }
}

beforeEach(() => {
  SizedObserver.instances = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

const FOCUSED: PyramidTree = {
  root: {
    key: "root",
    label: "离散数学",
    level: 0,
    state: "root",
    children: [
      {
        key: "ch-Ch1 命题",
        label: "Ch1 命题（2）",
        level: 1,
        state: "done",
        children: [],
        expandable: true,
      },
      {
        key: "ch-Ch2 复合命题",
        label: "Ch2 复合命题",
        level: 1,
        state: "now",
        children: [
          {
            key: "sec-§2.1 逻辑等价",
            label: "§2.1 逻辑等价",
            level: 2,
            state: "now",
            children: [
              {
                key: "c-concepts/020-demorgan.md",
                label: "德摩根律",
                level: 3,
                state: "done",
                children: [],
              },
            ],
          },
        ],
      },
    ],
  },
  lessonsDone: 2,
  concepts: 3,
  todaySections: 1,
  summary: "学到哪了 · 离散数学 · 学过 2 课 · 3 个知识点 · 今天 +1 节",
};

describe("PyramidChart：只展开一章", () => {
  it("fit 时按容器宽度等比缩小", () => {
    const { container } = render(<PyramidChart tree={FOCUSED} fit />);
    expect(container.querySelector("svg.bear-pyr")?.getAttribute("width")).toBe("100%");
  });

  it("不 fit 时按布局原尺寸", () => {
    const { container } = render(<PyramidChart tree={FOCUSED} />);
    expect(Number(container.querySelector("svg.bear-pyr")?.getAttribute("width"))).toBeGreaterThan(0);
  });

  it("可展开的章是按钮，下面一行小字写着「展开」，点了和回车都调 onPick", () => {
    const onPick = vi.fn();
    const { container } = render(<PyramidChart tree={FOCUSED} onPick={onPick} />);
    const buttons = [...container.querySelectorAll('g[role="button"]')];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute("tabindex")).toBe("0");
    expect(buttons[0]?.textContent).toContain("Ch1 命题（2）");
    expect(buttons[0]?.textContent).toContain(pyramidStrings.open);
    fireEvent.click(buttons[0]!);
    expect(onPick).toHaveBeenCalledWith("ch-Ch1 命题");
    fireEvent.keyDown(buttons[0]!, { key: "Enter" });
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it("没传 onPick 时章还是按钮但不报错", () => {
    const { container } = render(<PyramidChart tree={FOCUSED} />);
    const button = container.querySelector('g[role="button"]');
    expect(button).not.toBeNull();
    fireEvent.click(button!);
    fireEvent.keyDown(button!, { key: "Enter" });
  });
});

describe("PyramidChart：缩放有下限", () => {
  function layoutWidth(): number {
    const { container } = render(<PyramidChart tree={FOCUSED} />);
    const width = Number(container.querySelector("svg.bear-pyr")?.getAttribute("width"));
    cleanup();
    return width;
  }

  it("容器宽是布局的 0.9 时按容器缩到 100%", () => {
    const width = layoutWidth();
    vi.stubGlobal("ResizeObserver", SizedObserver);
    const { container } = render(<PyramidChart tree={FOCUSED} fit />);
    act(() => SizedObserver.report(width * 0.9));
    expect(container.querySelector("svg.bear-pyr")?.getAttribute("width")).toBe("100%");
  });

  it("容器宽只有布局的一半时按原尺寸画、横向滚到今天", () => {
    const width = layoutWidth();
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => width / 2,
    });
    vi.stubGlobal("ResizeObserver", SizedObserver);
    try {
      const { container } = render(<PyramidChart tree={FOCUSED} fit />);
      act(() => SizedObserver.report(width / 2));
      expect(Number(container.querySelector("svg.bear-pyr")?.getAttribute("width"))).toBe(width);
      const wrap = container.querySelector(".bear-pyr-wrap") as HTMLElement;
      const now = [...container.querySelectorAll("text.bear-pyr-t")].find(
        (item) => item.textContent === "Ch2 复合命题",
      )!;
      expect(wrap.scrollLeft).toBeCloseTo(Number(now.getAttribute("x")) - width / 4, 5);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
    }
  });
});

describe("PyramidChart：滚到今天", () => {
  it("scrollToNow 把外层滚到今天那章中间", () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => 100,
    });
    try {
      const { container } = render(<PyramidChart tree={FOCUSED} scrollToNow />);
      const wrap = container.querySelector(".bear-pyr-wrap") as HTMLElement;
      const now = [...container.querySelectorAll("text.bear-pyr-t")].find(
        (item) => item.textContent === "Ch2 复合命题",
      )!;
      expect(wrap.scrollLeft).toBeCloseTo(Number(now.getAttribute("x")) - 50, 5);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
    }
  });

  it("不传 scrollToNow 不动横向位置", () => {
    const { container } = render(<PyramidChart tree={FOCUSED} />);
    expect((container.querySelector(".bear-pyr-wrap") as HTMLElement).scrollLeft).toBe(0);
  });
});
