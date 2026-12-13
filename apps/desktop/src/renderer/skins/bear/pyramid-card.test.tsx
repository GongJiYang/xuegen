import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { CourseSubjectContext } from "./tiles-context.js";
import { StudyTabSwitchContext } from "./study-slot.js";
import { PyramidCard, PyramidSlot } from "./pyramid-card.js";

const pyramidMock = vi.hoisted(() => ({ usePyramid: vi.fn() }));
vi.mock("../../core/pyramid/use-pyramid.js", () => ({ usePyramid: pyramidMock.usePyramid }));

const OPEN_KEY = "xg.pyramid.open";

const SUBJECT = { id: "discrete-math", title: "离散数学" };

const TREE: PyramidTree = {
  root: { key: "root", label: "离散数学", level: 0, state: "root", children: [] },
  lessonsDone: 6,
  concepts: 7,
  todaySections: 3,
  summary: "学到哪了 · 离散数学 · 学过 6 课 · 7 个知识点 · 今天 +3 节",
};

function ready(): void {
  pyramidMock.usePyramid.mockReturnValue({ state: { status: "ready", value: TREE } });
}

beforeEach(() => {
  pyramidMock.usePyramid.mockReset();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("PyramidCard", () => {
  it("加载中不占位", () => {
    pyramidMock.usePyramid.mockReturnValue({ state: { status: "loading" } });
    const { container } = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("出错和没数据也不占位", () => {
    pyramidMock.usePyramid.mockReturnValue({
      state: { status: "error", code: "unknown", message: "坏了" },
    });
    const { container } = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
    cleanup();
    pyramidMock.usePyramid.mockReturnValue({ state: { status: "ready", value: null } });
    const second = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    expect(second.container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("默认收起：一行摘要，没有图", () => {
    ready();
    const { container } = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    expect(pyramidMock.usePyramid).toHaveBeenCalledWith("discrete-math", "离散数学");
    expect(container.querySelector(".bear-pyr-card")?.hasAttribute("data-open")).toBe(false);
    expect(screen.getByText(TREE.summary)).toBeTruthy();
    expect(container.querySelector("svg.bear-pyr")).toBeNull();
  });

  it("点展开出图，再点收起，状态记在本机", async () => {
    ready();
    const { container } = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.open }));
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
    expect(container.querySelector(".bear-pyr-card")?.hasAttribute("data-open")).toBe(true);
    expect(window.localStorage.getItem(OPEN_KEY)).toBe("1");
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.collapse }));
    expect(container.querySelector("svg.bear-pyr")).toBeNull();
    expect(window.localStorage.getItem(OPEN_KEY)).toBe("0");
  });

  it("本机记着展开时打开就出图", () => {
    ready();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} onExpand={vi.fn()} />);
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
  });

  it("点放大交给外面", async () => {
    ready();
    const onExpand = vi.fn();
    render(<PyramidCard subject={SUBJECT} onExpand={onExpand} />);
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.expand }));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });
});

describe("PyramidSlot", () => {
  it("没有科目时不画", () => {
    ready();
    const { container } = render(
      <StudyTabSwitchContext.Provider value={{ request: null, open: vi.fn() }}>
        <PyramidSlot />
      </StudyTabSwitchContext.Provider>,
    );
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("有科目时出卡，放大切到「结构」", async () => {
    ready();
    const open = vi.fn();
    const { container } = render(
      <StudyTabSwitchContext.Provider value={{ request: null, open }}>
        <CourseSubjectContext.Provider value={SUBJECT}>
          <PyramidSlot />
        </CourseSubjectContext.Provider>
      </StudyTabSwitchContext.Provider>,
    );
    expect(container.querySelector(".bear-pyr-card")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.expand }));
    expect(open).toHaveBeenCalledWith("structure");
  });
});
