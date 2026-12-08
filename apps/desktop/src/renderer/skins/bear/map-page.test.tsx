/**
 * 学习地图页（plan-map-1208 ④）：四列 + 未分层、抽屉结构树、相关蓝框。
 *
 * 数据钩子都 mock 成 ready：地图用 #347 测试里的真实形状，结构树复用科目页
 * 的 `SubjectOutlineView`（Ch3 讲了一半，展开两节；Ch1 有三个知识点）。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LearningMap, MapSubject } from "@shared/learning-map.js";
import type {
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../../core/subject/outline-view.js";
import { mapView } from "../../core/map/map-view.js";
import { mapStrings } from "../../core/map/strings.js";
import { setTodayOverride } from "../../core/today.js";
import { MapPage } from "./map-page.js";

const mapHook = vi.hoisted(() => ({ useLearningMap: vi.fn() }));
const outlineHook = vi.hoisted(() => ({ useSubjectOutline: vi.fn() }));

vi.mock("../../core/map/use-learning-map.js", () => mapHook);
vi.mock("../../core/subject/use-subject-outline.js", () => outlineHook);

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
  date: "2026-11-17",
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
        subject({ id: null, name: "计算理论", state: "todo", cycle: "C3" }),
      ],
    },
    {
      name: "B 计算系统",
      subjects: [subject({ id: null, name: "计算机体系结构", state: "todo", cycle: "C3" })],
    },
    {
      name: "C 计算方法与交互",
      subjects: [subject({ id: "ai-ml", name: "人工智能与机器学习", state: "off", concepts: 3 })],
    },
    {
      name: "D 应用与工程",
      subjects: [subject({ id: "software-engineering", name: "软件工程", state: "done", cycle: "C1", lessons: { done: 8, total: 8 } })],
    },
    {
      name: "未分层",
      subjects: [subject({ id: null, name: "候选系统专项 1", state: "todo", cycle: "C12", concepts: 1 })],
    },
  ],
  counts: { subjects: 8, now: 2, aux: 1, concepts: 35 },
};

const VIEW = mapView(MAP);

function lesson(id: string, state: LessonMark["state"]): LessonMark {
  return { id, date: "2026-11-01", dateLabel: "11-01", state };
}

function section(label: string, title: string, lessons: LessonMark[], concepts = 0): OutlineSection {
  return {
    label,
    title,
    from: 0,
    to: 0,
    lessons,
    afterReads: [],
    concepts: Array.from({ length: concepts }, (_, index) => ({
      title: `${label} 概念${index + 1}`,
      path: `concepts/${label}-${index + 1}.md`,
      pages: "1–2",
    })),
  };
}

function chapter(
  label: string,
  title: string,
  state: OutlineChapter["state"],
  sections: OutlineSection[],
): OutlineChapter {
  return { label, title, from: 0, to: 0, sections, state, status: "", donePages: 0 };
}

const COURSE: CourseOutline = {
  slug: "discrete-math-epp",
  title: "离散数学",
  book: "epp",
  bookTitle: "Epp · Discrete Mathematics",
  short: "Epp",
  summary: "",
  next: null,
  skips: [],
  chapters: [
    chapter("Ch1", "Speaking Mathematically", "done", [
      section("§1.1", "数学语言", [lesson("D1", "done")], 3),
    ]),
    chapter("Ch2", "Logic of Compound Statements", "done", [
      section("§2.1", "复合命题", [lesson("D2", "done")]),
    ]),
    chapter("Ch3", "Logic of Quantified Statements", "partial", [
      section("§3.1–3.2", "谓词与量词", [lesson("D4", "done")]),
      section("§3.3–3.4", "多重量词", [lesson("D5", "partial")]),
    ]),
  ],
};

const OUTLINE: SubjectOutlineView = {
  title: "离散数学",
  courses: [COURSE],
  concepts: [
    { title: "概念一", path: "a.md", cites: "1", lesson: "D1", noPages: false },
    { title: "概念二", path: "b.md", cites: "2", lesson: "D2", noPages: false },
  ],
};

function nodeByName(name: string): HTMLElement {
  const nodes = [...document.querySelectorAll<HTMLElement>(".bear-map-node")];
  const found = nodes.find((node) => node.querySelector("b")?.textContent === name);
  if (found === undefined) throw new Error(`node not found: ${name}`);
  return found;
}

beforeEach(() => {
  setTodayOverride("2026-11-17");
  mapHook.useLearningMap.mockReturnValue({
    state: { status: "ready", value: VIEW },
    reload: vi.fn(),
    mutate: vi.fn(),
  });
  outlineHook.useSubjectOutline.mockReturnValue({
    state: { status: "ready", value: OUTLINE },
    reload: vi.fn(),
    mutate: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setTodayOverride(null);
});

describe("学习地图 分块", () => {
  it("四层 + 未分层各一列，列名照数据", () => {
    const { container } = render(<MapPage onOpenSubject={vi.fn()} />);
    const names = [...container.querySelectorAll(".bear-map-lane h3")].map((el) => el.textContent);
    expect(names).toEqual([
      "A 数学与理论基础",
      "B 计算系统",
      "C 计算方法与交互",
      "D 应用与工程",
      "未分层",
    ]);
    expect(container.querySelector(".bear-map-legend")?.textContent).toContain(mapStrings.legendNow);
  });

  it("离散节点的状态行与进度条", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const node = nodeByName("离散数学");
    expect(node.querySelector("span")?.textContent).toBe("C1 主项 · 5/15 课 · 13 知识点");
    const bar = node.querySelector<HTMLElement>(".bear-map-bar > i");
    expect(bar).not.toBeNull();
    expect(bar?.style.width).toBe("33%");
  });

  it("还没有科目页的节点禁用并带 data-ghost", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const ghost = nodeByName("计算理论") as HTMLButtonElement;
    expect(ghost.disabled).toBe(true);
    expect(ghost.hasAttribute("data-ghost")).toBe(true);
    expect(ghost.getAttribute("title")).toBe(mapStrings.noPage);
  });
});

describe("学习地图 抽屉", () => {
  it("点离散科目出抽屉，相关科目加蓝框", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nodeByName("离散数学"));
    expect(document.querySelector(".bear-map-drawer")).not.toBeNull();
    expect(nodeByName("离散数学").hasAttribute("data-selected")).toBe(true);
    expect(nodeByName("数据结构与算法").hasAttribute("data-related")).toBe(true);
  });

  it("抽屉里 Ch3 展开两节，Ch1 只显示三个知识点", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nodeByName("离散数学"));
    const sections = [...document.querySelectorAll(".bear-map-book li li")].map((el) => el.textContent);
    expect(sections).toEqual(["§3.1–3.2 谓词与量词", "§3.3–3.4 多重量词"]);
    expect(document.querySelector(".bear-map-book")?.textContent).not.toContain("§1.1");
    expect(screen.getByText("3 个知识点")).toBeTruthy();
  });

  it("✕ 关抽屉", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nodeByName("离散数学"));
    await userEvent.click(screen.getByRole("button", { name: mapStrings.close }));
    expect(document.querySelector(".bear-map-drawer")).toBeNull();
  });

  it("Esc 关抽屉", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nodeByName("离散数学"));
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".bear-map-drawer")).toBeNull();
  });

  it("「打开科目页 →」调 onOpenSubject", async () => {
    const onOpenSubject = vi.fn();
    render(<MapPage onOpenSubject={onOpenSubject} />);
    await userEvent.click(nodeByName("离散数学"));
    await userEvent.click(screen.getByRole("button", { name: mapStrings.openSubject }));
    expect(onOpenSubject).toHaveBeenCalledWith("discrete-math");
  });

  it("再点已选的科目关抽屉", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nodeByName("离散数学"));
    expect(document.querySelector(".bear-map-drawer")).not.toBeNull();
    await userEvent.click(nodeByName("离散数学"));
    expect(document.querySelector(".bear-map-drawer")).toBeNull();
  });
});
