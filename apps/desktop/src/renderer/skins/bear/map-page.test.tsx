import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LearningMap, MapRoute, MapSubject } from "@shared/learning-map.js";
import type {
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../../core/subject/outline-view.js";
import { mapView } from "../../core/map/map-view.js";
import { routeView } from "../../core/map/route-view.js";
import { mapStrings } from "../../core/map/strings.js";
import { setTodayOverride } from "../../core/today.js";
import { MapPage } from "./map-page.js";

const mapHook = vi.hoisted(() => ({ useLearningMap: vi.fn() }));
const outlineHook = vi.hoisted(() => ({ useSubjectOutline: vi.fn() }));
const routeHook = vi.hoisted(() => ({ useMapRoute: vi.fn() }));

vi.mock("../../core/map/use-learning-map.js", () => mapHook);
vi.mock("../../core/subject/use-subject-outline.js", () => outlineHook);
vi.mock("../../core/map/use-map-route.js", () => routeHook);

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
      subjects: [
        subject({ id: null, name: "候选系统专项 1", state: "todo", cycle: "C12", concepts: 1 }),
        subject({ id: null, name: "候选系统专项 2", state: "todo", cycle: "C12" }),
      ],
    },
  ],
  counts: { subjects: 9, now: 2, aux: 1, concepts: 36 },
};

const VIEW = mapView(MAP);

const ROUTE: MapRoute = {
  date: "2026-11-17",
  route: "计算机知识体系 v19",
  current: "C1",
  rows: [
    {
      id: "C1",
      start: "2026-11-06",
      end: "2027-01-12",
      plannedEnd: "2027-01-12",
      status: "进行中",
      recovery: false,
      when: "now",
      main: [
        { name: "离散数学", title: null, lessons: 15, done: 4 },
        { name: "编程语言与编程范式", title: null, lessons: 14, done: 3 },
      ],
      aux: ["数据结构与算法"],
      missing: 0,
    },
    {
      id: "恢复周",
      start: "2027-03-03",
      end: "2027-03-09",
      plannedEnd: "2027-03-09",
      status: "",
      recovery: true,
      when: "later",
      main: [],
      aux: [],
      missing: 0,
    },
    {
      id: "C2",
      start: "2027-01-13",
      end: "2027-03-02",
      plannedEnd: "2027-03-02",
      status: "未开始",
      recovery: false,
      when: "next",
      main: [
        { name: "数据结构与算法", title: "算法（第 4 版）", lessons: 16, done: null },
        { name: "C 与系统编程", title: null, lessons: null, done: null },
      ],
      aux: [],
      missing: 1,
    },
    {
      id: "C3",
      start: "2027-03-10",
      end: "2027-04-20",
      plannedEnd: "2027-04-20",
      status: "未开始",
      recovery: false,
      when: "later",
      main: [{ name: "计算理论", title: null, lessons: null, done: null }],
      aux: [],
      missing: 1,
    },
  ],
  counts: { cycles: 3, filled: 3, missing: 2 },
};

const ROUTE_VIEW = routeView(ROUTE);
const EMPTY_ROUTE_VIEW = routeView({
  date: "2026-11-17",
  route: null,
  current: "C1",
  rows: [],
  counts: { cycles: 0, filled: 0, missing: 0 },
});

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
  const nodes = [...document.querySelectorAll<HTMLElement>(".bear-map-chip")];
  const found = nodes.find((node) => node.querySelector("span")?.textContent === name);
  if (found === undefined) throw new Error(`node not found: ${name}`);
  return found;
}

function nowByName(name: string): HTMLElement {
  const cards = [...document.querySelectorAll<HTMLElement>(".bear-map-nowcard")];
  const found = cards.find((card) => card.querySelector("b")?.textContent === name);
  if (found === undefined) throw new Error(`now card not found: ${name}`);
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
  routeHook.useMapRoute.mockReturnValue({
    state: { status: "ready", value: ROUTE_VIEW },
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
  it("四层各一列，列名带门数，未分层并进 D", () => {
    const { container } = render(<MapPage onOpenSubject={vi.fn()} />);
    const names = [...container.querySelectorAll(".bear-map-lane h3")].map((el) => el.textContent);
    expect(names).toEqual([
      "A 数学与理论基础 · 4",
      "B 计算系统 · 1",
      "C 计算方法与交互 · 1",
      "D 应用与工程 · 2",
    ]);
    expect(container.querySelector(".bear-map-legend")?.textContent).toContain(mapStrings.legendNow);
  });

  it("每门一行，带周期", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const chip = nodeByName("离散数学");
    expect(chip.querySelector("em")?.textContent).toBe("C1");
    expect(nodeByName("计算理论").querySelector("em")?.textContent).toBe("C3");
    expect(nodeByName("人工智能与机器学习").querySelector("em")?.textContent).toBe("路线外");
  });

  it("还没有科目页的科目禁用并带提示", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const ghost = nodeByName("计算理论") as HTMLButtonElement;
    expect(ghost.disabled).toBe(true);
    expect(ghost.getAttribute("title")).toBe(mapStrings.noPage);
  });

  it("合并的候选专项一行，禁用", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const pick = nodeByName("C12 再选 2 门专项") as HTMLButtonElement;
    expect(pick.disabled).toBe(true);
    expect(pick.querySelector("em")?.textContent).toBe("C12");
    expect(document.querySelectorAll(".bear-map-chip").length).toBe(8);
  });
});

describe("学习地图 现在", () => {
  it("主项在前、预读在后，带状态行与进度条", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    const cards = [...document.querySelectorAll<HTMLElement>(".bear-map-nowcard")];
    expect(cards.map((card) => card.querySelector("b")?.textContent)).toEqual([
      "编程语言与编程范式",
      "离散数学",
      "数据结构与算法",
    ]);
    const card = nowByName("离散数学");
    expect(card.querySelector("span")?.textContent).toBe("C1 主项 · 5/15 课 · 13 知识点");
    const bar = card.querySelector<HTMLElement>(".bear-map-bar > i");
    expect(bar?.style.width).toBe("33%");
    expect(card.getAttribute("data-state")).toBe("now");
  });

  it("点现在卡开抽屉", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(nowByName("离散数学"));
    expect(document.querySelector(".bear-map-drawer")).not.toBeNull();
    expect(nodeByName("离散数学").hasAttribute("data-selected")).toBe(true);
  });

  it("没有在学和预读时不出「现在」", () => {
    mapHook.useLearningMap.mockReturnValue({
      state: {
        status: "ready",
        value: mapView({
          ...MAP,
          layers: MAP.layers.map((layer) => ({
            name: layer.name,
            subjects: layer.subjects.map((item) => ({ ...item, state: "todo" as const })),
          })),
          counts: { ...MAP.counts, now: 0, aux: 0 },
        }),
      },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    render(<MapPage onOpenSubject={vi.fn()} />);
    expect(document.querySelector(".bear-map-now")).toBeNull();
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

describe("学习地图 路线页签", () => {
  it("默认在科目页签，看不到路线", () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: mapStrings.tabSubjects }).getAttribute("aria-current"),
    ).toBe("page");
    expect(document.querySelector(".bear-mr")).toBeNull();
  });

  it("点路线：高亮页签、四行、当前周期含进行中、图例隐藏", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: mapStrings.tabRoute }));
    expect(
      screen.getByRole("button", { name: mapStrings.tabRoute }).getAttribute("aria-current"),
    ).toBe("page");
    const rows = document.querySelectorAll(".bear-mr-row");
    expect(rows).toHaveLength(3);
    expect(document.querySelectorAll(".bear-mr-gap")).toHaveLength(1);
    const now = document.querySelector(".bear-mr-row[data-when=\"now\"]");
    expect(now?.textContent).toContain("进行中");
    expect(document.querySelector(".bear-map-legend")).toBeNull();
  });

  it("再点科目回到分块", async () => {
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: mapStrings.tabRoute }));
    await userEvent.click(screen.getByRole("button", { name: mapStrings.tabSubjects }));
    expect(document.querySelector(".bear-mr")).toBeNull();
    expect(document.querySelector(".bear-map-lanes")).not.toBeNull();
  });

  it("空路线显示提示", async () => {
    routeHook.useMapRoute.mockReturnValue({
      state: { status: "ready", value: EMPTY_ROUTE_VIEW },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    render(<MapPage onOpenSubject={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: mapStrings.tabRoute }));
    expect(screen.getByText(mapStrings.routeEmpty)).toBeTruthy();
  });
});
