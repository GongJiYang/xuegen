import "./test-element-animate.js";
import { Fragment, StrictMode, useContext, useEffect, type ReactNode } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFoldNode } from "@shared/canvas-fold.js";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasLessonSection,
  type CanvasListItem,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { setTodayOverride, todayKey } from "../../core/today.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { navStrings } from "../../core/nav/strings.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { useVaultReloadAll, VaultReloadProvider } from "../../core/board/reload-registry.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import type { ControlCardRow } from "../../core/board/control-card.js";
import type { ShellProps } from "../contract.js";
import { ControlCard } from "./control-card.js";
import { ProgressPanel } from "./progress-panel.js";
import { TodayPanel } from "./today-panel.js";
import { DomainsSinkContext, type DomainsSink } from "./tiles-context.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";

const TODAY = "2026-12-29";
const NOW = "2026-12-29T09:00:00.000Z";
const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
}));
vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: clientMock.subscribe,
}));

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let subjectOutline: SubjectOutline;
let subjectToday: CourseToday[];
let startSections: Record<string, CanvasLessonSection[]>;
let openSubjectHandler: ((subject: string) => Promise<unknown>) | null;

function makeDoc(subject: string | null, nodes: CanvasDocNode[] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title: subject ?? "画布", subject, now: NOW });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      ...(subject === null ? {} : { subject, home: true as const }),
    },
  };
}

function materialNode(): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "书",
      file: "raw/books/b.pdf",
      pages: 40,
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "§5.2", from: 1, to: 10 }],
      teach: {},
    },
  };
}

function lessonCard(id: string, over: { n?: number; total?: number; at?: string; x?: number; y?: number } = {}): CanvasDocNode {
  const n = over.n ?? 1;
  const total = over.total ?? 2;
  return {
    id,
    type: "text",
    x: over.x ?? 480,
    y: over.y ?? 0,
    width: 480,
    height: 80,
    text: `## 卡${id}`,
    xuegen: {
      kind: "card",
      card: { n, total, title: `卡${id}`, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "§5.2" },
      at: over.at ?? NOW,
      lesson: "math/D9",
    },
  };
}

function entry(lessonId: string, sections: CanvasLessonSection[]): CanvasLessonEntry {
  return {
    course: "math",
    lesson: lessonId,
    topic: `${lessonId} 主题`,
    sections,
    missing: [],
    at: NOW,
  };
}

function lesson(id: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date: TODAY,
    plannedDate: TODAY,
    kind: "new",
    content: `Ch5 §5.4：${id} 主题`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function courseToday(slug: string, title: string, id: string, over: Partial<CourseToday> = {}): CourseToday {
  const open = lesson(id);
  return {
    slug,
    title,
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: open,
    defaultLesson: open,
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...over,
  };
}

function homeItem(subject: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id: `home-${subject}`,
    title: subject,
    subject,
    type: "note",
    created: NOW,
    updated: NOW,
    worked: NOW,
    nodes: 0,
    home: true,
    ...over,
  };
}

function outlineLesson(id: string, done = false) {
  return { id, date: TODAY, plannedDate: TODAY, done, content: `Ch5 §5.4：${id} 主题` };
}

function outline(courses: SubjectOutline["courses"]): SubjectOutline {
  return { subject: { id: "discrete-math", title: "离散数学" }, courses, concepts: [] };
}

function courseOutline(slug: string, title: string, nextId: string | null) {
  return {
    slug,
    title,
    book: null,
    lessons: nextId === null ? [] : [outlineLesson(nextId)],
    overview: null,
    skips: [],
  };
}

beforeEach(() => {
  setTodayOverride(TODAY);
  docs = new Map();
  listItems = [];
  subjectOutline = { subject: { id: "discrete-math", title: "离散数学" }, courses: [], concepts: [] };
  subjectToday = [];
  startSections = {};
  openSubjectHandler = null;
  window.localStorage.clear();
  resetTeachStore();
  resetLinkStore();
  resetAskStore();
  resetGradeStore();
  resetReviewStore();
  clientMock.data.mockReset();
  clientMock.send.mockReset();
  clientMock.subscribe.mockReset();
  clientMock.subscribe.mockImplementation(() => () => undefined);
  clientMock.send.mockImplementation(() => undefined);
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "canvas.openSubject") {
      const subject = request.subject as string;
      if (openSubjectHandler !== null) return openSubjectHandler(subject);
      const existing = listItems.find((item) => item.home === true && item.subject === subject);
      if (existing !== undefined) {
        return Promise.resolve({ ok: true, data: { canvasId: existing.id, title: existing.title, created: false } });
      }
      const id = `home-${subject}`;
      const doc = makeDoc(subject);
      docs.set(id, doc);
      listItems = [...listItems, homeItem(subject, { id, title: subject })];
      return Promise.resolve({ ok: true, data: { canvasId: id, title: subject, created: true } });
    }
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.startLesson") {
      const id = request.id as string;
      const course = request.course as string;
      const lessonId = request.lesson as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const key = `${course}/${lessonId}`;
      const existing = current.xuegen.lessons?.[key];
      const sections = existing?.sections ?? startSections[key] ?? [];
      const nextEntry: CanvasLessonEntry = existing ?? {
        course,
        lesson: lessonId,
        topic: `${lessonId} 主题`,
        sections,
        missing: [],
        at: NOW,
      };
      docs.set(id, {
        ...current,
        xuegen: {
          ...current.xuegen,
          learning: key,
          lessons: { ...(current.xuegen.lessons ?? {}), [key]: nextEntry },
        },
      });
      listItems = listItems.map((item) =>
        item.id === id ? { ...item, learning: { course, lesson: lessonId, topic: `${lessonId} 主题` } } : item,
      );
      return Promise.resolve({
        ok: true,
        data: { course, lesson: lessonId, topic: nextEntry.topic, sections: nextEntry.sections, missing: nextEntry.missing },
      });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const result = applyCanvasPatch(current, request.patch as CanvasPatch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "canvas.fromCoursePreview") {
      return Promise.resolve({ ok: true, data: { course: "math", canvasId: null, total: 0, missing: 0 } });
    }
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: subjectOutline });
    if (kind === "course.today") return Promise.resolve({ ok: true, data: subjectToday });
    if (kind === "canvas.trashList") return Promise.resolve({ ok: true, data: [] });
    if (kind === "domain.glossary") return Promise.resolve({ ok: false, code: "unknown", error: "no glossary" });
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  setTodayOverride(null);
});

const DOMAINS = [{ id: "discrete-math", title: "离散数学", courses: ["math"] }];

function Sink({ domains, children, reload = false }: { domains: DomainsSink["domains"]; children?: ReactNode; reload?: boolean }) {
  const setDomains = useContext(DomainsSinkContext);
  const reloadAll = useVaultReloadAll();
  useEffect(() => {
    setDomains?.({ domains, open: vi.fn(), bookSubjects: {} });
  }, [setDomains, domains]);
  return (
    <>
      {children}
      {reload && (
        <button type="button" onClick={() => reloadAll()}>
          刷新库
        </button>
      )}
    </>
  );
}

function baseProps(over: Partial<ShellProps> = {}): ShellProps {
  const panels = {
    ...SAMPLE_PANELS,
    today: {
      ...SAMPLE_PANELS.today,
      courseToday: {},
      onStudyCourse: vi.fn(),
      agentReady: true,
    },
    progress: {
      ...SAMPLE_PANELS.progress,
      onStudy: vi.fn(),
    },
  };
  return {
    children: null,
    tabs: {
      items: [{ key: "control", label: "总控", active: true, busy: false }],
      onPick: vi.fn(),
    },
    sessionTitle: null,
    control: { mood: "idle" },
    contextUsage: contextUsageView({ tokens: 0, contextWindow: 100, percent: 0 }, false, vi.fn()),
    skins: [{ id: "bear", name: "Bear" }],
    activeSkin: "bear",
    onSelectSkin: vi.fn(),
    bodyFont: "hei",
    onBodyFont: vi.fn(),
    bodyScale: 1,
    onBodyScale: vi.fn(),
    skinOptions: {},
    onSkinOption: vi.fn(),
    onWindowBackground: vi.fn(),
    models: SAMPLE_MODELS,
    currentModel: SAMPLE_MODELS[0] ?? null,
    onSelectModel: vi.fn(),
    thinkingLevel: "medium",
    thinkingLevels: ["low", "medium", "high"],
    onSelectThinking: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSessions: vi.fn(),
    sessions: {
      open: false,
      onOpenChange: vi.fn(),
      status: "ready",
      groups: [],
      onPick: vi.fn(),
      onNew: vi.fn(),
      courseFiles: {},
      courseLessonSessions: {},
      courses: [
        {
          slug: "math",
          label: "离散数学（Epp）",
          sub: null,
          topic: null,
          tomorrow: null,
          group: "cycle" as const,
          line: { when: "today" as const, date: TODAY, label: "D8", topic: "D8 主题" },
        },
      ],
      onOpenCourse: vi.fn(),
    },
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: [{ id: "progress", name: "总进度", shortcut: "1" }],
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels,
    planbook: <div className="fake-planbook" />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...over,
  };
}

function row(over: Partial<ControlCardRow> & { slug: string; lessonId: string }): ControlCardRow {
  const { slug, lessonId, ...rest } = over;
  return {
    group: "lesson",
    mark: "now",
    text: `离散 ${lessonId} · §5.4`,
    button: "开课 →",
    action: { kind: "study", slug, lesson: lessonId },
    hint: null,
    lessons: [{ slug, name: "离散", id: lessonId, content: "§5.4", date: TODAY }],
    ...rest,
  };
}

function cardProps(rows: ControlCardRow[], onAction = vi.fn()) {
  return {
    view: { headline: "C1 · 第 1 周 · 周二", rows },
    onAction,
    onAskBrief: vi.fn(),
    busy: false,
    error: null,
    extract: null,
    older: null,
  };
}

function studyCalls() {
  return clientMock.data.mock.calls
    .map((call: unknown[]) => call[0] as Record<string, unknown>)
    .filter((request) => request.kind === "canvas.startLesson");
}

function teachNextCalls() {
  return clientMock.send.mock.calls
    .map((call: unknown[]) => call[0] as Record<string, unknown>)
    .filter((request) => request.type === "canvas-teach" && request.action === "next");
}

describe("总控、计划本、科目资料、辅助课的「学这节」", () => {
  it.each([["一遍", Fragment], ["两遍", StrictMode]])("今日卡主课点「学这节 →」打开画布并讲一次，旧的 studyCourse 没被调（启动动作执行%s）", async (_name, Mode) => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.2" }];
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    const onAction = vi.fn();
    const domains = DOMAINS;
    const { container } = render(
      <Mode><ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={domains}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      /></Mode>,
    );
    const button = await screen.findByRole("button", { name: "学这节 →" });
    await userEvent.click(button);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    expect(studyCalls()[0]).toMatchObject({ kind: "canvas.startLesson", course: "math", lesson: "D9" });
    await waitFor(() => expect(teachNextCalls()).toHaveLength(1));
    expect(teachNextCalls()[0]).toMatchObject({ materialId: "m1", sectionId: "s1", lesson: "math/D9" });
    expect(onAction).not.toHaveBeenCalled();
  });

  it.each([["一遍", Fragment], ["两遍", StrictMode]])("还没有这科画布时先建再讲，只讲一次（启动动作执行%s）", async (_name, Mode) => {
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    startSections["math/D9"] = [];
    const domains = DOMAINS;
    render(
      <Mode><ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={domains}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })])} />
            </Sink>
          ),
        })}
      /></Mode>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" })),
    );
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    await waitFor(() => expect(teachNextCalls()).toHaveLength(1));
    expect(clientMock.data.mock.calls
      .map((call: unknown[]) => call[0] as Record<string, unknown>)
      .filter((request) => request.kind === "canvas.openSubject")).toHaveLength(1);
  });

  it("「之前没上的」每一节也走画布，课次用那一节", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D8"] = [];
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    const onAction = vi.fn();
    const domains = DOMAINS;
    const missed = row({ slug: "math", lessonId: "D8", missed: true, mark: "plan", text: "离散 D8 · §5.4" });
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={domains}>
              <ControlCard {...cardProps([missed], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const study = await screen.findByRole("button", { name: "学这节 →" });
    await userEvent.click(study);
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    expect(studyCalls()[0]).toMatchObject({ course: "math", lesson: "D8" });
    expect(onAction).not.toHaveBeenCalled();
  });

  it("辅助课点「学这节 →」也走画布，没点名课次时用 currentLessonOf 算出来", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D7"] = [];
    subjectToday = [courseToday("math", "离散数学", "D7")];
    const onStudyCourse = vi.fn();
    const day = {
      date: TODAY,
      weekday: "周二",
      cycle: "C1",
      week: 6,
      type: "深度" as const,
      subject: null,
      course: null,
      aux: "discrete-math",
      auxCourse: "math",
      auxBook: null,
      names: { math: "离散" },
      subjects: { "discrete-math": "离散" },
      roles: { math: "aux" as const },
      lessons: [{ course: "math", id: "D7", content: "Ch5 §5.4：D7 主题" }],
      overdue: [],
    };
    const panels = baseProps().panels;
    const todayProps = {
      ...panels.today,
      cycleToday: { status: "ready" as const, value: day },
      courseToday: { math: subjectToday[0]! },
      onStudyCourse,
    };
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: { ...panels, today: todayProps },
          planbook: (
            <Sink domains={DOMAINS}>
              <TodayPanel {...todayProps} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "学这节 →" });
    await userEvent.click(button);
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    expect(studyCalls()[0]).toMatchObject({ course: "math", lesson: "D7" });
    expect(onStudyCourse).not.toHaveBeenCalled();
  });

  it("在学 D9 的科目：写「接着学 →」，点了只移到最后一张，不发 next", async () => {
    listItems = [homeItem("discrete-math", { learning: { course: "math", lesson: "D9", topic: "D9 主题" } })];
    docs.set("home-discrete-math", {
      ...makeDoc("discrete-math", [
        materialNode(),
        lessonCard("c1", { n: 1, total: 2, at: "2026-12-29T09:00:00.000Z" }),
        lessonCard("c2", { n: 2, total: 2, at: "2026-12-29T09:01:00.000Z", y: 200 }),
      ]),
      xuegen: {
        ...makeDoc("discrete-math").xuegen,
        learning: "math/D9",
        lessons: { "math/D9": entry("D9", [{ material: "m1", section: "s1", label: "§5.2" }]) },
      },
    });
    const material = docs.get("home-discrete-math")!.nodes[0]!;
    docs.set("home-discrete-math", {
      ...docs.get("home-discrete-math")!,
      nodes: [
        {
          ...material,
          xuegen: {
            ...material.xuegen,
            teach: { s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] } },
          },
        } as CanvasDocNode,
        lessonCard("c1", { n: 1, total: 2, at: "2026-12-29T09:00:00.000Z" }),
        lessonCard("c2", { n: 2, total: 2, at: "2026-12-29T09:01:00.000Z", y: 200 }),
      ],
    });
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    const onAction = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "接着学 →" });
    await userEvent.click(button);
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    await waitFor(() => expect(document.querySelector('[data-node-slot="c2"]')).not.toBeNull());
    expect(teachNextCalls()).toHaveLength(0);
    expect(onAction).not.toHaveBeenCalled();
    expect(clientMock.data.mock.calls
      .map((call: unknown[]) => call[0] as Record<string, unknown>)
      .filter((request) => request.kind === "canvas-teach")).toHaveLength(0);
  });

  it.each([
    ["没有对应的科目", { domains: [{ id: "other", title: "别的科" }], courseToday: {} }, "开课 →", "now"],
    ["课程停用", { domains: DOMAINS, courseToday: {} }, "开课 →", "now"],
    ["今天已在旧的上课里开过", { domains: DOMAINS, courseToday: {} }, "接着上完 →", "now"],
  ])("照旧走旧路：%s，文字和动作都照旧", async (_name, input, label, mark) => {
    const domains = input.domains as typeof DOMAINS;
    const todayCourse =
      _name === "课程停用"
        ? courseToday("math", "离散数学", "D9", { archived: true })
        : courseToday("math", "离散数学", "D9");
    const courseTodayMap = _name === "没有对应的科目" ? { math: todayCourse } : { math: todayCourse };
    const opened =
      _name === "今天已在旧的上课里开过"
        ? { math: { day: TODAY, lessons: { D9: "/sessions/d9.jsonl" } } }
        : {};
    const onAction = vi.fn();
    const rowOver: Partial<ControlCardRow> & { slug: string; lessonId: string } = {
      slug: "math",
      lessonId: "D9",
      mark: mark as ControlCardRow["mark"],
      button: label,
    };
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: courseTodayMap },
          },
          sessions: {
            ...baseProps().sessions,
            courseFiles: opened.math === undefined ? {} : { math: "/sessions/d9.jsonl" },
            courseLessonSessions: opened,
          },
          planbook: (
            <Sink domains={domains}>
              <ControlCard {...cardProps([row(rowOver)], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: label });
    await userEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(studyCalls()).toHaveLength(0);
  });

  it("学完的一节在画布上学的：写「看这节 →」，点了打开画布、不发 startLesson、移到收起来的卡", async () => {
    const doneCourse = courseToday("math", "离散数学", "D9", {
      doneLessons: ["D9"],
      defaultLesson: lesson("D9", { done: true }),
    });
    listItems = [homeItem("discrete-math", { finished: ["math/D9"] })];
    const fold = buildFoldNode({
      id: "fold-1",
      lesson: "math/D9",
      topic: "D9 主题",
      open: false,
      at: NOW,
      x: 480,
      y: 2000,
    });
    docs.set("home-discrete-math", {
      ...makeDoc("discrete-math", [materialNode(), fold]),
      xuegen: {
        ...makeDoc("discrete-math").xuegen,
        lessons: {
          "math/D9": {
            ...entry("D9", []),
            finish: { record: "2026-12-29-01", at: NOW, undoable: true },
          },
        },
      },
    });
    window.localStorage.setItem("xuegen.canvas.view.home-discrete-math", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    subjectToday = [doneCourse];
    const onAction = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: doneCourse } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9", mark: "done", button: "回到这节课 →" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "看这节 →" }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("xuegen.canvas.view.home-discrete-math") ?? "null").y).toBeLessThan(0),
    );
    expect(studyCalls()).toHaveLength(0);
    expect(teachNextCalls()).toHaveLength(0);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("学完的一节在画布上已展开或没有折卡时：停在最后一张讲解卡，不发 startLesson", async () => {
    const doneCourse = courseToday("math", "离散数学", "D9", {
      doneLessons: ["D9"],
      defaultLesson: lesson("D9", { done: true }),
    });
    listItems = [homeItem("discrete-math", { finished: ["math/D9"] })];
    const openFold = buildFoldNode({
      id: "fold-1",
      lesson: "math/D9",
      topic: "D9 主题",
      open: true,
      at: NOW,
      x: 0,
      y: 0,
    });
    const card = lessonCard("c1", { n: 1, total: 1, at: NOW, x: 480, y: 2000 });
    docs.set("home-discrete-math", {
      ...makeDoc("discrete-math", [materialNode(), openFold, card]),
      xuegen: {
        ...makeDoc("discrete-math").xuegen,
        lessons: {
          "math/D9": {
            ...entry("D9", []),
            finish: { record: "2026-12-29-01", at: NOW, undoable: true },
          },
        },
      },
    });
    window.localStorage.setItem("xuegen.canvas.view.home-discrete-math", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    subjectToday = [doneCourse];
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: doneCourse } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9", mark: "done", button: "回到这节课 →" })])} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "看这节 →" }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem("xuegen.canvas.view.home-discrete-math") ?? "null").y).toBeLessThan(0),
    );
    expect(studyCalls()).toHaveLength(0);
    expect(teachNextCalls()).toHaveLength(0);
  });

  it("学完的一节在旧对话里上的：写「看这节 →」，点了打开那次对话并切到会话页", async () => {
    const doneCourse = courseToday("math", "离散数学", "D9", {
      doneLessons: ["D9"],
      defaultLesson: lesson("D9", { done: true }),
    });
    subjectToday = [doneCourse];
    const onPick = vi.fn();
    const onAction = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: doneCourse } },
          },
          sessions: {
            ...baseProps().sessions,
            groups: [
              {
                date: TODAY,
                label: "今天",
                rows: [
                  {
                    file: "/sessions/d9.jsonl",
                    time: "09:00",
                    kind: "course",
                    slug: "math",
                    tag: "离散",
                    title: "D9 归纳法",
                    question: null,
                    count: 2,
                    current: false,
                  },
                ],
              },
            ],
            onPick,
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9", mark: "done", button: "回到这节课 →" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "看这节 →" }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith("/sessions/d9.jsonl"));
    await waitFor(() => expect(window.localStorage.getItem("xuegen.nav.page")).toBe("session"));
    expect(studyCalls()).toHaveLength(0);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("学完的一节两处都没有：不显示按钮", async () => {
    const doneCourse = courseToday("math", "离散数学", "D9", {
      doneLessons: ["D9"],
      defaultLesson: lesson("D9", { done: true }),
    });
    subjectToday = [doneCourse];
    const onAction = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: doneCourse } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9", mark: "done", button: "回到这节课 →" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    await screen.findByText("离散 D9 · §5.4");
    expect(screen.queryByRole("button", { name: "看这节 →" })).toBeNull();
    expect(screen.queryByRole("button", { name: "回到这节课 →" })).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("总控里没排期的课写「打开画布 →」，点了打开画布、不发消息、不开旧对话", async () => {
    const onOpenCourse = vi.fn();
    const onAction = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: {
              ...baseProps().panels.today,
              courseToday: { math: courseToday("math", "离散数学", "D9", { hasSchedule: false }) },
            },
          },
          sessions: { ...baseProps().sessions, onOpenCourse },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "打开画布 →" });
    await userEvent.click(button);
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" })),
    );
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(onAction).not.toHaveBeenCalled();
    expect(onOpenCourse).not.toHaveBeenCalled();
    expect(studyCalls()).toHaveLength(0);
    expect(clientMock.send.mock.calls.some((call: unknown[]) => (call[0] as { type: string }).type === "canvas-teach")).toBe(false);
  });

  it("计划本里没排期的课写「打开画布 →」，点了打开画布，不走旧的 onStudy", async () => {
    const panels = baseProps().panels;
    const onStudy = vi.fn();
    const onOpenCourse = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...panels,
            today: {
              ...panels.today,
              courseToday: { math: courseToday("math", "离散数学", "D9", { hasSchedule: false }) },
            },
            progress: {
              ...panels.progress,
              courses: { status: "ready", value: [courseSummary("math", "离散数学")] },
              startedToday: {},
              onStudy,
            },
          },
          sessions: { ...baseProps().sessions, onOpenCourse },
          planbook: (
            <Sink domains={DOMAINS}>
              <ProgressPanel
                {...panels.progress}
                tool="progress"
                courses={{ status: "ready", value: [courseSummary("math", "离散数学")] }}
                startedToday={{}}
                onStudy={onStudy}
                overview={{ status: "loading" }}
                groups={null}
              />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "打开画布 →" });
    await userEvent.click(button);
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" })),
    );
    expect(onStudy).not.toHaveBeenCalled();
    expect(onOpenCourse).not.toHaveBeenCalled();
    expect(studyCalls()).toHaveLength(0);
  });

  it("科目资料里没排期的课写「打开画布 →」，点了打开画布", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    subjectToday = [courseToday("math", "离散数学", "D8", { hasSchedule: false })];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const onOpenCourse = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          sessions: { ...baseProps().sessions, onOpenCourse },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    window.localStorage.setItem("xuegen.nav.page", "session");
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(await screen.findByRole("button", { name: "科目资料" }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject"));
    const buttons = screen.getAllByRole("button", { name: /打开画布 →/ });
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    await userEvent.click(buttons[0]!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(onOpenCourse).not.toHaveBeenCalled();
    expect(studyCalls()).toHaveLength(0);
  });

  it("课程数据还没读出来时点按钮也打开画布，不开旧对话", async () => {
    const original = clientMock.data.getMockImplementation()!;
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if ((request.kind as string) === "course.today") return new Promise(() => undefined);
      return original(request);
    });
    const onOpenCourse = vi.fn();
    const onAction = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: null },
          },
          sessions: { ...baseProps().sessions, onOpenCourse },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "学这节 →" });
    await userEvent.click(button);
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "discrete-math" })),
    );
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(onAction).not.toHaveBeenCalled();
    expect(onOpenCourse).not.toHaveBeenCalled();
    expect(studyCalls()).toHaveLength(0);
  });

  it("上到一半的旧课在总控写「接着上完 →」，点了回旧对话", async () => {
    const onOpenCourse = vi.fn();
    const onAction = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: courseToday("math", "离散数学", "D9") } },
          },
          sessions: {
            ...baseProps().sessions,
            courseFiles: { math: "/sessions/d9.jsonl" },
            courseLessonSessions: { math: { day: TODAY, lessons: { D9: "/sessions/d9.jsonl" } } },
            onOpenCourse,
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    const button = await screen.findByRole("button", { name: "接着上完 →" });
    await userEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(studyCalls()).toHaveLength(0);
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.openSubject")).toBe(false);
  });

  it("等画布打开时点了别的页，不开始讲也不把人拉回来", async () => {
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    let resolveOpen: (value: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => {
      resolveOpen = resolve;
    });
    openSubjectHandler = () => pending;
    const onAction = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })], onAction)} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject" })),
    );
    await userEvent.click(screen.getByRole("button", { name: navStrings.map }));
    await act(async () => {
      resolveOpen({ ok: true, data: { canvasId: "home-discrete-math", title: "离散数学", created: true } });
      await pending;
    });
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("map");
    expect(studyCalls()).toHaveLength(0);
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.read")).toBe(false);
  });

  it("等画布打开时点了别的会话，不开始讲", async () => {
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    let resolveOpen: (value: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => {
      resolveOpen = resolve;
    });
    openSubjectHandler = () => pending;
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          sessions: {
            ...baseProps().sessions,
            groups: [
              {
                date: TODAY,
                label: "今天",
                rows: [
                  {
                    file: "old.md",
                    time: "09:00",
                    kind: "course",
                    slug: "math",
                    tag: "离散",
                    title: "D1 课",
                    question: null,
                    count: 1,
                    current: true,
                  },
                ],
              },
            ],
            onPick,
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })])} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject" })),
    );
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-more')!);
    await userEvent.click(await screen.findByRole("menuitem", { name: navStrings.previousChats(1) }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /D1/ }));
    await act(async () => {
      resolveOpen({ ok: true, data: { canvasId: "home-discrete-math", title: "离散数学", created: true } });
      await pending;
    });
    expect(onPick).toHaveBeenCalledWith("old.md");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).not.toBe("canvas");
    expect(studyCalls()).toHaveLength(0);
  });

  it("「课程进度」插件关着也照样讲", async () => {
    const home = makeDoc("discrete-math", [materialNode()]);
    docs.set("home-discrete-math", {
      ...home,
      xuegen: { ...home.xuegen, plugins: { course: false } },
    });
    listItems = [homeItem("discrete-math")];
    startSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.2" }];
    subjectToday = [courseToday("math", "离散数学", "D9")];
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })])} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    await waitFor(() => expect(teachNextCalls()).toHaveLength(1));
  });

  it("讲课插件关着：只打开画布，有提示，没请求", async () => {
    const home = makeDoc("discrete-math", [materialNode()]);
    docs.set("home-discrete-math", {
      ...home,
      xuegen: { ...home.xuegen, plugins: { teach: false } },
    });
    listItems = [homeItem("discrete-math")];
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })])} />
            </Sink>
          ),
        })}
      />,
    );
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain(courseLineStrings.teachOffHint));
    expect(studyCalls()).toHaveLength(0);
    expect(clientMock.send.mock.calls.some((call: unknown[]) => (call[0] as { type: string }).type === "canvas-teach")).toBe(false);
  });

  it("开始讲以后切走再回来、画布刷新、重新渲染都没有第二次 startLesson", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D9"] = [];
    subjectOutline = outline([courseOutline("math", "离散数学", "D9")]);
    subjectToday = [courseToday("math", "离散数学", "D9")];
    function Reloader() {
      const reload = useVaultReloadAll();
      return (
        <button type="button" onClick={() => reload()}>
          刷新库
        </button>
      );
    }
    const tree = (
      <>
        <ShellWithSidebar
          {...baseProps({
            panels: {
              ...baseProps().panels,
              today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
            },
            planbook: (
              <Sink domains={DOMAINS}>
                <ControlCard {...cardProps([row({ slug: "math", lessonId: "D9" })])} />
              </Sink>
            ),
          })}
        />
        <Reloader />
      </>
    );
    const view = render(<VaultReloadProvider>{tree}</VaultReloadProvider>);
    await userEvent.click(await screen.findByRole("button", { name: "学这节 →" }));
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    await waitFor(() => expect(document.querySelector(".bear-canvas")).not.toBeNull());
    await userEvent.click(screen.getByRole("button", { name: navStrings.map }));
    await userEvent.click(view.container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(view.container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(screen.getByRole("button", { name: "刷新库" }));
    view.rerender(<VaultReloadProvider>{tree}</VaultReloadProvider>);
    await act(async () => {
      await Promise.resolve();
    });
    expect(studyCalls()).toHaveLength(1);
  });

  it("总进度里的按钮也走画布", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D9"] = [];
    subjectToday = [courseToday("math", "离散数学", "D9")];
    const panels = baseProps().panels;
    const onStudy = vi.fn();
    render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...panels,
            today: { ...panels.today, courseToday: { math: subjectToday[0]! } },
            progress: {
              ...panels.progress,
              courses: { status: "ready", value: [courseSummary("math", "离散数学")] },
              startedToday: {},
              onStudy,
            },
          },
          planbook: (
            <Sink domains={DOMAINS}>
              <ProgressPanel
                {...panels.progress}
                tool="progress"
                courses={{ status: "ready", value: [courseSummary("math", "离散数学")] }}
                startedToday={{}}
                onStudy={onStudy}
                overview={{ status: "loading" }}
                groups={null}
              />
            </Sink>
          ),
        })}
      />,
    );
    const study = await screen.findByRole("button", { name: "学这节 →" });
    await userEvent.click(study);
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    expect(studyCalls()[0]).toMatchObject({ course: "math", lesson: "D9" });
    expect(onStudy).not.toHaveBeenCalled();
  });
});

function courseSummary(slug: string, title: string) {
  return {
    slug,
    title,
    weekLabel: "第 1 周",
    week: { done: 0, total: 1, tasks: [] },
    overall: { done: 0, total: 1 },
    lastRecord: null,
    nextSession: null,
    styleHint: null,
    verified: [],
    archived: false,
    archivedOn: null,
  };
}

describe("科目资料页的课次按钮和标题行", () => {
  async function openSubjectPage(container: HTMLElement) {
    window.localStorage.setItem("xuegen.nav.page", "session");
    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(await screen.findByRole("button", { name: "科目资料" }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject"));
  }

  it("没学的课次写「学这节 →」，点了在画布上讲；标题行写「学 D8 →」", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    startSections["math/D8"] = [];
    subjectToday = [courseToday("math", "离散数学", "D8")];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    await openSubjectPage(container);
    expect(screen.getByRole("button", { name: "学 D8 →" })).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: /学这节 →/ });
    await userEvent.click(buttons[0]!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitFor(() => expect(studyCalls()).toHaveLength(1));
    expect(studyCalls()[0]).toMatchObject({ course: "math", lesson: "D8" });
  });

  it("在学 D9 的科目资料标题行写「接着学 D9 →」", async () => {
    listItems = [homeItem("discrete-math", { learning: { course: "math", lesson: "D9", topic: "D9 主题" } })];
    docs.set("home-discrete-math", {
      ...makeDoc("discrete-math", []),
      xuegen: {
        ...makeDoc("discrete-math").xuegen,
        learning: "math/D9",
        lessons: { "math/D9": entry("D9", []) },
      },
    });
    subjectToday = [courseToday("math", "离散数学", "D8")];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    await openSubjectPage(container);
    expect(screen.getByRole("button", { name: "接着学 D9 →" })).toBeTruthy();
  });

  it("没排期的课、这科已有画布和概念页：顶上只有一个「打开画布」", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    subjectToday = [courseToday("math", "离散数学", "D8", { hasSchedule: false })];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const original = clientMock.data.getMockImplementation()!;
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if ((request.kind as string) === "canvas.fromCoursePreview") {
        return Promise.resolve({
          ok: true,
          data: { course: "math", canvasId: "home-discrete-math", total: 1, missing: 0 },
        });
      }
      return original(request);
    });
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    await openSubjectPage(container);
    const head = container.querySelector(".bear-sp-head") as HTMLElement;
    expect(within(head).getAllByRole("button", { name: /打开画布/ })).toHaveLength(1);
    expect(within(head).getByRole("button", { name: "打开画布" })).toBeTruthy();
    expect(within(head).queryByRole("button", { name: "打开画布 →" })).toBeNull();
  });

  it("没排期的课、这科没有概念页：顶上是「打开画布 →」", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    subjectToday = [courseToday("math", "离散数学", "D8", { hasSchedule: false })];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! } },
          },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    await openSubjectPage(container);
    const head = container.querySelector(".bear-sp-head") as HTMLElement;
    expect(within(head).getByRole("button", { name: "打开画布 →" })).toBeTruthy();
    expect(within(head).queryByRole("button", { name: "打开画布" })).toBeNull();
  });

  it("今天已在旧的上课里开过且画布没在学同一节：科目资料页仍写旧字「上这节 →」并走旧路", async () => {
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    subjectToday = [courseToday("math", "离散数学", "D8")];
    subjectOutline = outline([
      {
        slug: "math",
        title: "离散数学",
        book: null,
        lessons: [outlineLesson("D8")],
        overview: null,
        skips: [],
      },
    ]);
    const onStudyCourse = vi.fn();
    const onOpenCourse = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: { ...baseProps().panels.today, courseToday: { math: subjectToday[0]! }, onStudyCourse },
          },
          sessions: {
            ...baseProps().sessions,
            courseFiles: { math: "/sessions/d8.jsonl" },
            courseLessonSessions: { math: { day: todayKey(), lessons: { D8: "/sessions/d8.jsonl" } } },
            onOpenCourse,
          },
          planbook: <Sink domains={DOMAINS} />,
        })}
      />,
    );
    await openSubjectPage(container);
    expect(screen.getByRole("button", { name: "接着上完 D8 →" })).toBeTruthy();
    const lessonButtons = screen.getAllByRole("button", { name: /接着上完 →/ });
    await userEvent.click(lessonButtons[0]!);
    expect(onStudyCourse).toHaveBeenCalledWith("math", "D8");
    expect(studyCalls()).toHaveLength(0);
    await waitFor(() => expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false));
  });
});

describe("侧栏和会话列表仍走旧的上课", () => {
  it("侧栏今天行点「开课」仍调旧的 onOpenCourse，不去画布", async () => {
    subjectToday = [courseToday("math", "离散数学", "D9")];
    listItems = [homeItem("discrete-math")];
    docs.set("home-discrete-math", makeDoc("discrete-math", [materialNode()]));
    const onOpenCourse = vi.fn();
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...baseProps({
          panels: {
            ...baseProps().panels,
            today: {
              ...baseProps().panels.today,
              courseToday: { math: subjectToday[0]! },
              onStudyCourse: onOpenCourse,
            },
          },
          sessions: {
            ...baseProps().sessions,
            groups: [],
            courses: [
              {
                slug: "math",
                label: "离散数学（Epp）",
                sub: null,
                topic: null,
                tomorrow: null,
                group: "cycle",
                line: { when: "today", date: TODAY, label: "D9", topic: "D9 主题" },
              },
            ],
            onOpenCourse,
            onPick,
          },
          planbook: <Sink domains={[{ id: "other", title: "其他科目" }]} />,
        })}
      />,
    );
    const dayRow = await waitFor(() => {
      const row = container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="course:math"] .bear-side-row-main');
      expect(row).not.toBeNull();
      return row as HTMLButtonElement;
    });
    await userEvent.click(dayRow);
    expect(onOpenCourse).toHaveBeenCalledWith("math", "D9");
    expect(studyCalls()).toHaveLength(0);
  });
});
