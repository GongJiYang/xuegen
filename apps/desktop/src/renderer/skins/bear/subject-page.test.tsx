/**
 * 科目页（subject-page-1206 ②③）：章 / 知识点 / 问这门课 / 资料。
 *
 * The data hook and the 领域 reader hook are mocked so the page can be checked
 * with one ready view: Ch3 is half taught (default open) and Ch11 is a skipped
 * chapter that must not expand.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DomainTerm } from "@shared/data-protocol.js";
import type { SubjectOutlineView, CourseOutline } from "../../core/subject/outline-view.js";
import type { DomainState } from "../../core/board/use-domain.js";
import type { DomainSection } from "../../core/board/domain.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { readingStrings } from "../../core/content/reading-strings.js";
import { CONCEPTS, structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { setTodayOverride } from "../../core/today.js";
import { SubjectPage, type SubjectPageProps } from "./subject-page.js";

const outlineMock = vi.hoisted(() => ({ useSubjectOutline: vi.fn() }));
const domainMock = vi.hoisted(() => ({ useDomain: vi.fn() }));
const structureMock = vi.hoisted(() => ({ useStructure: vi.fn() }));

vi.mock("../../core/subject/use-subject-outline.js", () => outlineMock);
vi.mock("../../core/board/use-domain.js", () => domainMock);
vi.mock("../../core/structure/use-structure.js", () => structureMock);

const order: DomainTerm = {
  term: "量词顺序",
  en: null,
  path: "concepts/020-order.md",
  page: "CTM：量词顺序",
  kind: "page",
  definition: null,
};

const sections: DomainSection[] = [{ label: "Epp D5", entries: [order] }];

function domain(overrides: Partial<DomainState> = {}): DomainState {
  return {
    glossary: { subject: "discrete-math", title: "离散数学", summary: null, groups: [], other: [] },
    query: "",
    setQuery: vi.fn(),
    sections,
    total: 1,
    page: null,
    openPage: vi.fn(),
    closePage: vi.fn(),
    step: vi.fn(),
    ...overrides,
  };
}

function course(overrides: Partial<CourseOutline> = {}): CourseOutline {
  return {
    slug: "discrete-math-epp",
    title: "离散数学（Epp, 5th ed）",
    book: "epp",
    bookTitle: "离散数学（Epp, 5th ed）",
    short: "Epp",
    summary: "讲过 1 次 · 还剩 2 次（排到 11-20）",
    next: { id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "planned" },
    skips: [{ title: "Ch11", chapters: [11], sections: [], reason: "先推后学概率" }],
    chapters: [
      {
        label: "Ch3",
        title: "量化命题逻辑",
        from: 108,
        to: 159,
        state: "partial",
        status: "◐ 讲到 §3.3",
        donePages: 23,
        sections: [
          {
            label: "§3.1",
            title: "谓词与量词",
            from: 108,
            to: 121,
            lessons: [{ id: "D4", date: "2026-11-14", dateLabel: "11-14", state: "done" }],
            afterReads: [
              { index: 1, book: "Epp", label: "课后读", pages: "109–126", date: "2026-11-14", done: false },
            ],
            concepts: [{ title: "量词引入", path: "concepts/040-quant.md", pages: "pp.110–115" }],
          },
          {
            label: "§3.2",
            title: "量化命题的否定",
            from: 122,
            to: 130,
            lessons: [{ id: "D4", date: "2026-11-14", dateLabel: "11-14", state: "done" }],
            afterReads: [],
            concepts: [],
          },
          {
            label: "§3.3",
            title: "多重量词",
            from: 131,
            to: 145,
            lessons: [{ id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "partial" }],
            afterReads: [],
            concepts: [
              { title: "量词否定", path: "concepts/010-negation.md", pages: "pp.131–139" },
              { title: "量词顺序", path: "concepts/020-order.md", pages: "pp.137–138" },
            ],
          },
          {
            label: "§3.4",
            title: "量词推理",
            from: 146,
            to: 159,
            lessons: [{ id: "D5", date: "2026-11-18", dateLabel: "11-18", state: "partial" }],
            afterReads: [],
            concepts: [],
          },
        ],
      },
      {
        label: "Ch11",
        title: "概率",
        from: 760,
        to: 790,
        state: "none",
        status: "",
        donePages: 0,
        sections: [
          {
            label: "§11.1",
            title: "样本空间",
            from: 760,
            to: 790,
            lessons: [],
            afterReads: [],
            concepts: [],
          },
        ],
      },
    ],
    ...overrides,
  };
}

function view(overrides: Partial<SubjectOutlineView> = {}): SubjectOutlineView {
  return {
    title: "离散数学",
    courses: [course()],
    concepts: [
      {
        title: "量词否定",
        path: "concepts/010-negation.md",
        cites: "Epp pp.131–139",
        lesson: "课外",
        noPages: false,
      },
      { title: "空来源", path: "concepts/030-empty.md", cites: "", lesson: "课外", noPages: true },
    ],
    ...overrides,
  };
}

function renderPage(overrides: {
  onAsk?: (question?: string) => void;
  onContinue?: () => void;
  onOpenShelf?: () => void;
  onStudyLesson?: (slug: string, lessonId: string) => void;
  agentReady?: boolean;
  onLectureNotes?: (slug: string, text: string) => void;
  askSessions?: SubjectPageProps["askSessions"];
  startTab?: SubjectPageProps["startTab"];
} = {}) {
  const onAsk = overrides.onAsk ?? vi.fn();
  const onContinue = overrides.onContinue ?? vi.fn();
  const onOpenShelf = overrides.onOpenShelf ?? vi.fn();
  const onStudyLesson = overrides.onStudyLesson ?? vi.fn();
  const onLectureNotes = overrides.onLectureNotes ?? vi.fn();
  const askSessions = overrides.askSessions ?? [
    { file: "d1.md", title: "全称例示是什么？", time: "10:12", date: "2026-11-17" },
    { file: "d0.md", title: "量词顺序是什么？", time: "21:30", date: "2026-12-04" },
  ];
  const rendered = render(
    <SubjectPage
      subjectId="discrete-math"
      title="离散数学"
      onAsk={onAsk}
      askSessions={askSessions}
      onPickSession={vi.fn()}
      onContinue={onContinue}
      onOpenShelf={onOpenShelf}
      onStudyLesson={onStudyLesson}
      agentReady={overrides.agentReady ?? true}
      onLectureNotes={onLectureNotes}
      {...(overrides.startTab === undefined ? {} : { startTab: overrides.startTab })}
      renderMarkdown={(markdown) => <div data-testid="md">{markdown}</div>}
    />,
  );
  return { ...rendered, onAsk, onContinue, onOpenShelf, onStudyLesson, onLectureNotes };
}

beforeEach(() => {
  setTodayOverride("2026-11-17");
  outlineMock.useSubjectOutline.mockReturnValue({ state: { status: "ready", value: view() }, reload: vi.fn(), mutate: vi.fn() });
  domainMock.useDomain.mockReturnValue(domain());
  structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: structureFixture() } });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setTodayOverride(null);
});

describe("科目页 章节", () => {
  it("在「知识点」后多一个「讲义」页签", () => {
    renderPage();
    const labels = [...screen.getByRole("navigation", { name: "离散数学" }).querySelectorAll("button")].map(
      (button) => button.textContent,
    );
    expect(labels).toContain("讲义");
    expect(labels.indexOf("讲义")).toBe(labels.indexOf(structureStrings.tab) + 1);
  });

  it("默认展开讲了一半的 Ch3，四节和 §3.3 的两个知识点小标都画出来", () => {
    const { container } = renderPage();
    expect(screen.getByText("Ch3")).toBeTruthy();
    expect(screen.getByText("§3.1")).toBeTruthy();
    expect(screen.getByText("§3.2")).toBeTruthy();
    expect(screen.getByText("§3.3")).toBeTruthy();
    expect(screen.getByText("§3.4")).toBeTruthy();
    const chips = [...container.querySelectorAll(".bear-sp-sec")].map((section) =>
      [...section.querySelectorAll(".bear-sp-kp")].map((chip) => chip.textContent),
    );
    expect(chips[2]).toHaveLength(2);
    expect(chips[2]?.join("")).toContain("量词否定");
    expect(chips[2]?.join("")).toContain("量词顺序");
  });

  it("讲了一半的课次显示 ◐ D5 · 讲了一半，用 is-partial 的 accent 色", () => {
    const { container } = renderPage();
    const marks = [...container.querySelectorAll(".bear-sp-mark.is-partial")];
    expect(marks).toHaveLength(2);
    expect(marks.map((mark) => mark.textContent)).toEqual([
      "◐ D5 · 讲了一半",
      "◐ D5 · 讲了一半",
    ]);
  });

  it("节名带 title，鼠标悬停能看到全名", () => {
    const { container } = renderPage();
    const title = container.querySelector<HTMLElement>(".bear-sp-sec-title");
    expect(title?.getAttribute("title")).toBe("§3.1 谓词与量词");
  });

  it("Ch11 写了不学：虚线卡片、状态写「不学：先推后学概率」，点不开", async () => {
    const { container } = renderPage();
    const skip = [...container.querySelectorAll<HTMLElement>(".bear-sp-ch")].find((card) =>
      card.textContent?.includes("Ch11"),
    );
    expect(skip?.className).toContain("is-skip");
    expect(skip?.textContent).toContain(subjectStrings.skip("先推后学概率"));
    expect(screen.queryByText("§11.1")).toBeNull();
    await userEvent.click(screen.getByText("Ch11"));
    expect(screen.queryByText("§11.1")).toBeNull();
  });

  it("没课次也没写不学：Ch11 写「未排课」，卡片带 is-unplanned、还能点开", async () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: view({ courses: [course({ skips: [] })] }) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const { container } = renderPage();
    const card = [...container.querySelectorAll<HTMLElement>(".bear-sp-ch")].find((item) =>
      item.textContent?.includes("Ch11"),
    );
    expect(card?.className).toContain("is-unplanned");
    expect(card?.className).not.toContain("is-skip");
    const status = card?.querySelector(".bear-sp-status");
    expect(status?.textContent).toBe(subjectStrings.unplanned);
    expect(status?.className).toContain("is-unplanned");
    await userEvent.click(screen.getByText("Ch11"));
    expect(screen.getByText("§11.1")).toBeTruthy();
  });

  it("课程页写了不学：Ch11 写「不学：先不学」，带 is-skip", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: {
        status: "ready",
        value: view({
          courses: [
            course({
              skips: [{ title: "Ch11", chapters: [11], sections: [], reason: "先不学" }],
            }),
          ],
        }),
      },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const { container } = renderPage();
    const card = [...container.querySelectorAll<HTMLElement>(".bear-sp-ch")].find((item) =>
      item.textContent?.includes("Ch11"),
    );
    expect(card?.className).toContain("is-skip");
    expect(card?.querySelector(".bear-sp-status")?.textContent).toBe("不学：先不学");
  });

  it("点知识点小标切到知识点页签，并打开对应的概念页", async () => {
    const openPage = vi.fn();
    domainMock.useDomain.mockReturnValue(domain({ openPage }));
    renderPage();
    await userEvent.click(screen.getByText("量词顺序"));
    expect(openPage).toHaveBeenCalledWith(order, "Epp D5");
    const on = screen.getByRole("button", { name: /知识点/ });
    expect(on.className).toContain("is-on");
  });
});

describe("科目页 知识点", () => {
  it("列出出处与课次；没记页码的行写「页码没记」", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /知识点/ }));
    expect(screen.getByText("Epp pp.131–139")).toBeTruthy();
    expect(screen.getAllByText("课外").length).toBeGreaterThan(0);
    const warn = screen.getByText(subjectStrings.noPages);
    expect(warn.closest(".bear-sp-cite")?.className).toContain("is-warn");
  });

  it("每行有「找扩展阅读」，点了把 findPrompt 交给 onAsk", async () => {
    const onAsk = vi.fn();
    renderPage({ onAsk });
    await userEvent.click(screen.getByRole("button", { name: /知识点/ }));
    const find = screen.getAllByRole("button", { name: readingStrings.find });
    expect(find).toHaveLength(2);
    await userEvent.click(find[0] as Element);
    expect(onAsk).toHaveBeenCalledWith(readingStrings.findPrompt("量词否定"));
  });
});

describe("科目页 问这门课", () => {
  it("页签里直接输入：输入框写着「问离散数学里的词或概念…」，空着时「问 →」禁用", async () => {
    const { container } = renderPage();
    await userEvent.click(screen.getByRole("button", { name: /问这门课/ }));
    const input = screen.getByPlaceholderText(askStrings.placeholder("离散数学"));
    expect(input.className).toBe("bear-input bear-sp-askinput");
    expect(screen.getByText(subjectStrings.askIntro)).toBeTruthy();
    expect(container.querySelector(".bear-sp-askbox")).not.toBeNull();
    const send = screen.getByRole("button", { name: subjectStrings.askSend });
    expect(send.className).toContain("bear-btn");
    expect(send.className).toContain("bear-btn--md");
    expect((send as HTMLButtonElement).disabled).toBe(true);
  });

  it("输入问题回车调 onAsk，并清空输入框", async () => {
    const onAsk = vi.fn();
    renderPage({ onAsk });
    await userEvent.click(screen.getByRole("button", { name: /问这门课/ }));
    const input = screen.getByPlaceholderText(askStrings.placeholder("离散数学"));
    await userEvent.type(input, "全称例示是什么{Enter}");
    expect(onAsk).toHaveBeenCalledWith("全称例示是什么");
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("有词表时给出问法，点第一句调 onAsk", async () => {
    const onAsk = vi.fn();
    domainMock.useDomain.mockReturnValue(
      domain({
        glossary: {
          subject: "discrete-math",
          title: "离散数学",
          summary: null,
          groups: [],
          other: [
            { term: "全称例示", en: null, path: "concepts/050-uni.md", page: "全称例示", kind: "page", definition: null },
            { term: "量词顺序", en: null, path: "concepts/020-order.md", page: "量词顺序", kind: "page", definition: null },
          ],
        },
      }),
    );
    const { container } = renderPage({ onAsk });
    await userEvent.click(screen.getByRole("button", { name: /问这门课/ }));
    const chips = [...container.querySelectorAll(".bear-sp-ask-chips .bear-ask-chip")];
    expect(chips.length).toBeGreaterThan(0);
    await userEvent.click(chips[0] as Element);
    expect(onAsk).toHaveBeenCalledWith(chips[0]?.textContent);
  });

  it("没问过这一科时不画「问过的」", async () => {
    renderPage({ askSessions: [] });
    await userEvent.click(screen.getByRole("button", { name: /问这门课/ }));
    expect(screen.queryByText(subjectStrings.askedBefore)).toBeNull();
    expect(document.querySelector(".bear-sp-sessions")).toBeNull();
  });

  it("问过的：今天的行写「今天 10:12」，别的天写「12-04 21:30」", async () => {
    const { container } = renderPage();
    await userEvent.click(screen.getByRole("button", { name: /问这门课/ }));
    expect(screen.getByText(subjectStrings.askedBefore)).toBeTruthy();
    const times = [...container.querySelectorAll(".bear-sp-session-time")].map((node) => node.textContent);
    expect(times).toEqual(["今天 10:12", "12-04 21:30"]);
    const titles = [...container.querySelectorAll(".bear-sp-session-title")].map((node) => node.textContent);
    expect(titles).toEqual(["全称例示是什么？", "量词顺序是什么？"]);
  });

  it("startTab 指向知识点页签时一打开就在那一页", () => {
    renderPage({ startTab: "concepts" });
    expect(screen.getByRole("button", { name: /知识点/ }).className).toContain("is-on");
  });
});

describe("科目页 资料", () => {
  it("每门课写主线教材，点「去书房 →」调 onOpenShelf", async () => {
    const onOpenShelf = vi.fn();
    renderPage({ onOpenShelf });
    await userEvent.click(screen.getByRole("button", { name: /资料/ }));
    expect(screen.getAllByText("离散数学（Epp, 5th ed）").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.shelf }));
    expect(onOpenShelf).toHaveBeenCalledTimes(1);
  });
});

describe("科目页 状态", () => {
  it("加载中、出错、没有课各一行 muted", () => {
    outlineMock.useSubjectOutline.mockReturnValue({ state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() });
    const first = render(<SubjectPage {...base()} />);
    expect(document.querySelector(".bear-muted")).not.toBeNull();
    first.unmount();

    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "error", code: "read-failed", message: "x" },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const second = render(<SubjectPage {...base()} />);
    expect(document.querySelector(".bear-muted")).not.toBeNull();
    second.unmount();

    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: view({ courses: [] }) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    render(<SubjectPage {...base()} />);
    expect(screen.getByText(subjectStrings.noCourse)).toBeTruthy();
  });
});

function base() {
  return {
    subjectId: "discrete-math",
    title: "离散数学",
    onAsk: vi.fn(),
    askSessions: [],
    onPickSession: vi.fn(),
    onContinue: vi.fn(),
    onLectureNotes: vi.fn(),
    onOpenShelf: vi.fn(),
    renderMarkdown: (markdown: string) => <div>{markdown}</div>,
  };
}

function lessonView(
  lessons: { id: string; date: string; state: "done" | "partial" | "planned" }[],
  overrides: Partial<CourseOutline> = {},
): SubjectOutlineView {
  return view({
    courses: [
      course({
        chapters: [
          {
            label: "Ch3",
            title: "量化命题逻辑",
            from: 108,
            to: 159,
            state: "partial",
            status: "◐ 讲到 §3.2",
            donePages: 23,
            sections: [
              {
                label: "§3.1",
                title: "谓词与量词",
                from: 108,
                to: 159,
                lessons: lessons.map((lesson) => ({
                  id: lesson.id,
                  date: lesson.date,
                  dateLabel: lesson.date.slice(5),
                  state: lesson.state,
                })),
                afterReads: [],
                concepts: [],
              },
            ],
          },
        ],
        ...overrides,
      }),
    ],
  });
}

const STUDY_LESSONS = [
  { id: "D1", date: "2026-11-10", state: "done" as const },
  { id: "D8", date: "2026-11-16", state: "planned" as const },
  { id: "D12", date: "2026-12-04", state: "planned" as const },
  { id: "L2", date: "2026-12-08", state: "planned" as const },
  { id: "第3讲", date: "2026-12-15", state: "partial" as const },
];

describe("科目页 上这节", () => {
  it("没学的课次都是按钮，点了带上 slug 与那一节的编号", async () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: lessonView(STUDY_LESSONS) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const onStudyLesson = vi.fn();
    const { container } = renderPage({ onStudyLesson });
    const buttons = [...container.querySelectorAll<HTMLButtonElement>(".bear-sp-lesson")];
    expect(buttons).toHaveLength(4);
    expect(buttons.map((button) => button.querySelector(".bear-sp-go")?.textContent)).toEqual([
      subjectStrings.studyLesson,
      subjectStrings.studyLesson,
      subjectStrings.studyLesson,
      subjectStrings.studyLesson,
    ]);
    await userEvent.click(buttons.find((button) => button.textContent?.includes("D8"))!);
    expect(onStudyLesson).toHaveBeenLastCalledWith("discrete-math-epp", "D8");
    await userEvent.click(buttons.find((button) => button.textContent?.includes("D12"))!);
    expect(onStudyLesson).toHaveBeenLastCalledWith("discrete-math-epp", "D12");
    await userEvent.click(buttons.find((button) => button.textContent?.includes("L2"))!);
    expect(onStudyLesson).toHaveBeenLastCalledWith("discrete-math-epp", "L2");
    await userEvent.click(buttons.find((button) => button.textContent?.includes("第3讲"))!);
    expect(onStudyLesson).toHaveBeenLastCalledWith("discrete-math-epp", "第3讲");
  });

  it("学完的课次是纯文字，没有按钮", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: lessonView(STUDY_LESSONS) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const { container } = renderPage();
    const done = [...container.querySelectorAll(".bear-sp-mark.is-done")];
    expect(done.map((mark) => mark.textContent)).toEqual(["✓ D1 · 11-10"]);
    expect(done[0]?.closest("button")).toBeNull();
    expect(
      [...container.querySelectorAll(".bear-sp-lesson")].some((button) =>
        button.querySelector(".bear-sp-mark.is-done") !== null,
      ),
    ).toBe(false);
  });

  it("停用的课不出按钮", () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: lessonView(STUDY_LESSONS, { archived: true }) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const { container } = renderPage();
    expect(container.querySelectorAll(".bear-sp-lesson")).toHaveLength(0);
    expect(container.querySelectorAll(".bear-sp-mark.is-planned")).toHaveLength(3);
  });

  it("智能体没准备好时按钮不可点", async () => {
    outlineMock.useSubjectOutline.mockReturnValue({
      state: { status: "ready", value: lessonView(STUDY_LESSONS) },
      reload: vi.fn(),
      mutate: vi.fn(),
    });
    const onStudyLesson = vi.fn();
    const { container } = renderPage({ onStudyLesson, agentReady: false });
    const buttons = [...container.querySelectorAll<HTMLButtonElement>(".bear-sp-lesson")];
    expect(buttons).toHaveLength(4);
    expect(buttons.every((button) => button.disabled)).toBe(true);
    await userEvent.click(buttons[0]!);
    expect(onStudyLesson).not.toHaveBeenCalled();
  });
});

function mapCard(container: HTMLElement, label: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>(".bear-mm-card")].find(
    (node) => node.querySelector("b")?.textContent === label,
  );
  if (found === undefined) throw new Error(`no card ${label}`);
  return found;
}

function columnLabels(container: HTMLElement, index: number): (string | null)[] {
  const column = container.querySelectorAll(".bear-mm-col")[index];
  return [...(column?.querySelectorAll(".bear-mm-card b") ?? [])].map((node) => node.textContent);
}

describe("科目页 知识结构", () => {
  it("「知识点」后多一个「知识结构」页签", () => {
    renderPage();
    const labels = [...screen.getByRole("navigation", { name: "离散数学" }).querySelectorAll("button")].map(
      (button) => button.textContent,
    );
    expect(labels).toContain(structureStrings.tab);
    expect(labels.indexOf(structureStrings.tab)).toBe(
      labels.findIndex((label) => label?.startsWith("知识点")) + 1,
    );
  });

  it("打开就画四列，默认展开今天那一章 Ch4", () => {
    const { container } = renderPage({ startTab: "structure" });
    expect(container.querySelectorAll(".bear-mm-col")).toHaveLength(4);
    expect(columnLabels(container, 1)).toEqual([
      "Ch1 数学语言",
      "Ch2 复合命题逻辑",
      "Ch3 量化命题",
      "Ch4 证明方法",
      structureStrings.rest("Ch5", "Ch10"),
    ]);
    expect(columnLabels(container, 2)).toEqual([
      "§4.1 直接证明",
      structureStrings.planned,
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
    ]);
    expect(columnLabels(container, 3)).toEqual(["证明方法", "分情况证明", "反证与逆否"]);
  });

  it("点节换成那一节，点章换成那一章", async () => {
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(mapCard(container, "§4.6 反证与逆否"));
    expect(columnLabels(container, 3)).toEqual(["反证与逆否"]);
    await userEvent.click(mapCard(container, "Ch3 量化命题"));
    expect(columnLabels(container, 2)).toEqual(["§3.1 谓词与量词"]);
    expect(columnLabels(container, 3)).toEqual(["谓词与量词"]);
  });

  it("点知识点右边出详情，点 × 收起", async () => {
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(mapCard(container, "分情况证明"));
    const detail = container.querySelector(".bear-mm-detail");
    expect(detail?.querySelector("h4")?.textContent).toBe("分情况证明");
    expect(detail?.textContent).toContain(structureStrings.detailWhat);
    await userEvent.click(screen.getByRole("button", { name: structureStrings.close }));
    expect(container.querySelector(".bear-mm-detail")).toBeNull();
  });

  it("点科目卡回到今天那一章", async () => {
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(mapCard(container, "Ch3 量化命题"));
    await userEvent.click(mapCard(container, "离散数学"));
    expect(columnLabels(container, 2)).toEqual([
      "§4.1 直接证明",
      structureStrings.planned,
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
    ]);
  });

  it("「回到今天」把聚焦收回今天那一章", async () => {
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(mapCard(container, "Ch3 量化命题"));
    await userEvent.click(screen.getByRole("button", { name: structureStrings.back }));
    expect(columnLabels(container, 2)).toEqual([
      "§4.1 直接证明",
      structureStrings.planned,
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
    ]);
  });

  it("「学过的」只留学过的章，末尾没学的合成卡也不画", async () => {
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(screen.getByRole("button", { name: structureStrings.filterDone }));
    expect(columnLabels(container, 1)).toEqual(["Ch1 数学语言", "Ch2 复合命题逻辑", "Ch3 量化命题"]);
    expect(columnLabels(container, 3)).toEqual(["谓词与量词"]);
  });

  it("「打开概念页」切到知识点页签并打开那一页", async () => {
    const openPage = vi.fn();
    domainMock.useDomain.mockReturnValue(
      domain({
        openPage,
        sections: [
          {
            label: "Epp D7",
            entries: [{ ...order, term: "分情况证明", path: CONCEPTS.cases }],
          },
        ],
      }),
    );
    const { container } = renderPage({ startTab: "structure" });
    await userEvent.click(mapCard(container, "分情况证明"));
    await userEvent.click(screen.getByRole("button", { name: structureStrings.openPage }));
    expect(openPage).toHaveBeenCalledWith(expect.objectContaining({ path: CONCEPTS.cases }), "Epp D7");
    expect(screen.getByRole("button", { name: /知识点/ }).className).toContain("is-on");
  });

  it("「在这一科问」带着讲讲标题去问", async () => {
    const onAsk = vi.fn();
    const { container } = renderPage({ startTab: "structure", onAsk });
    await userEvent.click(mapCard(container, "分情况证明"));
    await userEvent.click(screen.getByRole("button", { name: structureStrings.ask }));
    expect(onAsk).toHaveBeenCalledWith(structureStrings.askAbout("分情况证明"));
  });

  it("加载中不画；出错一行；没有结构时给一句空态", () => {
    structureMock.useStructure.mockReturnValue({ state: { status: "loading" } });
    const loading = renderPage({ startTab: "structure" });
    expect(loading.container.querySelector(".bear-mm")).toBeNull();
    loading.unmount();

    structureMock.useStructure.mockReturnValue({
      state: { status: "error", code: "read-failed", message: "x" },
    });
    const failed = renderPage({ startTab: "structure" });
    expect(failed.container.querySelector(".bear-muted")?.textContent).toBe(subjectStrings.failed);
    failed.unmount();

    structureMock.useStructure.mockReturnValue({
      state: { status: "ready", value: { ...structureFixture(), chapters: [] } },
    });
    const empty = renderPage({ startTab: "structure" });
    expect(empty.getByText(structureStrings.empty)).toBeTruthy();
  });
});
