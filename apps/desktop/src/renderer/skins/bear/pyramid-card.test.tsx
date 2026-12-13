import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SubjectOutlineView } from "../../core/subject/outline-view.js";
import { pyramidTree } from "../../core/pyramid/pyramid-tree.js";
import { pyramidStrings } from "../../core/pyramid/strings.js";
import { CourseSubjectContext } from "./tiles-context.js";
import { PyramidCard, PyramidSlot } from "./pyramid-card.js";

const pyramidMock = vi.hoisted(() => ({ usePyramid: vi.fn() }));
vi.mock("../../core/pyramid/use-pyramid.js", () => ({ usePyramid: pyramidMock.usePyramid }));

const OPEN_KEY = "xg.pyramid.open";
const TODAY = "2026-12-14";

const SUBJECT = { id: "discrete-math", title: "离散数学" };

const VIEW: SubjectOutlineView = {
  title: "离散数学",
  courses: [
    {
      slug: "discrete-math-epp",
      title: "离散数学",
      book: "epp",
      bookTitle: "离散数学（Epp, 5th ed）",
      short: "Epp",
      summary: "",
      next: null,
      chapters: [
        {
          label: "Ch1",
          title: "命题",
          from: 0,
          to: 0,
          state: "done",
          status: "",
          donePages: 0,
          sections: [
            {
              label: "§1.1",
              title: "集合",
              from: 0,
              to: 0,
              lessons: [{ id: "D1", date: "2026-12-01", dateLabel: "12-01", state: "done" }],
              afterReads: [],
              concepts: [{ title: "子集", path: "concepts/010-subset.md", pages: "" }],
            },
          ],
        },
        {
          label: "Ch2",
          title: "复合命题",
          from: 0,
          to: 0,
          state: "partial",
          status: "",
          donePages: 0,
          sections: [
            {
              label: "§2.1",
              title: "逻辑等价",
              from: 0,
              to: 0,
              lessons: [{ id: "D2", date: TODAY, dateLabel: "12-14", state: "planned" }],
              afterReads: [],
              concepts: [{ title: "德摩根律", path: "concepts/020-demorgan.md", pages: "" }],
            },
          ],
        },
      ],
      skips: [],
    },
  ],
  concepts: [],
};

const FULL = pyramidTree(VIEW, "离散数学", TODAY)!;

const FULL_TEXTS = ["离散数学", "Ch1 命题", "§1.1 集合", "子集", "Ch2 复合命题", "§2.1 逻辑等价", "德摩根律"];
const FOCUSED_TEXTS = ["离散数学", "Ch1 命题（1）", "Ch2 复合命题", "§2.1 逻辑等价", "德摩根律"];

function texts(root: HTMLElement): (string | null)[] {
  return [...root.querySelectorAll("text.bear-pyr-t")].map((item) => item.textContent);
}

function wire(): void {
  pyramidMock.usePyramid.mockImplementation(
    (_subject: string | null, title: string, options?: { focus?: string }) => ({
      state: { status: "ready", value: pyramidTree(VIEW, title, TODAY, options) },
    }),
  );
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
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("出错和没数据也不占位", () => {
    pyramidMock.usePyramid.mockReturnValue({
      state: { status: "error", code: "unknown", message: "坏了" },
    });
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
    cleanup();
    pyramidMock.usePyramid.mockReturnValue({ state: { status: "ready", value: null } });
    const second = render(<PyramidCard subject={SUBJECT} />);
    expect(second.container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("默认收起：一行摘要，没有图", () => {
    wire();
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(pyramidMock.usePyramid).toHaveBeenCalledWith("discrete-math", "离散数学", {
      focus: "auto",
      expandDone: [],
    });
    expect(container.querySelector(".bear-pyr-card")?.hasAttribute("data-open")).toBe(false);
    expect(screen.getByText(FULL.summary)).toBeTruthy();
    expect(container.querySelector("svg.bear-pyr")).toBeNull();
  });

  it("点展开出图，再点收起，状态记在本机", async () => {
    wire();
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.open }));
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
    expect(container.querySelector(".bear-pyr-card")?.hasAttribute("data-open")).toBe(true);
    expect(window.localStorage.getItem(OPEN_KEY)).toBe("1");
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.collapse }));
    expect(container.querySelector("svg.bear-pyr")).toBeNull();
    expect(window.localStorage.getItem(OPEN_KEY)).toBe("0");
  });

  it("本机记着展开时打开就出图", () => {
    wire();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(container.querySelector("svg.bear-pyr")).not.toBeNull();
  });

  it("默认只展开今天那章", () => {
    wire();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(texts(container)).toEqual(FOCUSED_TEXTS);
  });

  it("点一个可展开的章后它展开、今天那章收起", () => {
    wire();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    fireEvent.click(container.querySelector('g[role="button"]')!);
    expect(texts(container)).toEqual([
      "离散数学",
      "Ch1 命题",
      "§1.1 集合",
      "子集",
      "Ch2 复合命题（1）",
    ]);
    expect(pyramidMock.usePyramid).toHaveBeenLastCalledWith("discrete-math", "离散数学", {
      focus: "ch-Ch1 命题",
      expandDone: [],
    });
  });

  it("放大打开弹框，弹框里是全树", async () => {
    wire();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    await userEvent.click(screen.getByRole("button", { name: pyramidStrings.expand }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(FULL.summary)).toBeTruthy();
    expect(texts(dialog)).toEqual(FULL_TEXTS);
    expect(texts(container)).toEqual(FOCUSED_TEXTS);
    await userEvent.click(within(dialog).getByRole("button", { name: pyramidStrings.close }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("PyramidCard：学过的节折起来", () => {
  const MIXED: SubjectOutlineView = {
    title: "离散数学",
    courses: [
      {
        ...VIEW.courses[0]!,
        chapters: [
          {
            label: "Ch2",
            title: "复合命题",
            from: 0,
            to: 0,
            state: "partial",
            status: "",
            donePages: 0,
            sections: [
              {
                label: "§2.1",
                title: "逻辑等价",
                from: 0,
                to: 0,
                lessons: [{ id: "D1", date: "2026-12-10", dateLabel: "12-10", state: "done" }],
                afterReads: [],
                concepts: [],
              },
              {
                label: "§2.2",
                title: "蕴含",
                from: 0,
                to: 0,
                lessons: [{ id: "D2", date: TODAY, dateLabel: "12-14", state: "planned" }],
                afterReads: [],
                concepts: [],
              },
            ],
          },
        ],
      },
    ],
    concepts: [],
  };

  function wireMixed(): void {
    pyramidMock.usePyramid.mockImplementation(
      (_subject: string | null, title: string, options?: { focus?: string }) => ({
        state: { status: "ready", value: pyramidTree(MIXED, title, TODAY, options) },
      }),
    );
  }

  it("点「已学 n 节」把它展开成学过的节", () => {
    wireMixed();
    window.localStorage.setItem(OPEN_KEY, "1");
    const { container } = render(<PyramidCard subject={SUBJECT} />);
    expect(texts(container)).toEqual(["离散数学", "Ch2 复合命题", "已学 1 节", "§2.2 蕴含"]);
    fireEvent.click(container.querySelector('g[role="button"]')!);
    expect(texts(container)).toEqual([
      "离散数学",
      "Ch2 复合命题",
      "§2.1 逻辑等价",
      "§2.2 蕴含",
    ]);
    expect(pyramidMock.usePyramid).toHaveBeenLastCalledWith("discrete-math", "离散数学", {
      focus: "auto",
      expandDone: ["ch-Ch2 复合命题-done"],
    });
  });
});

describe("PyramidSlot", () => {
  it("没有科目时不画", () => {
    wire();
    const { container } = render(<PyramidSlot />);
    expect(container.querySelector(".bear-pyr-card")).toBeNull();
  });

  it("有科目时出卡", () => {
    wire();
    const { container } = render(
      <CourseSubjectContext.Provider value={SUBJECT}>
        <PyramidSlot />
      </CourseSubjectContext.Provider>,
    );
    expect(container.querySelector(".bear-pyr-card")).not.toBeNull();
  });
});
