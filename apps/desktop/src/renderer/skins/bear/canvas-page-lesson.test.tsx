import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { LESSON_TARGET } from "@shared/canvas-teach.js";
import type { SubjectOutline, SubjectOutlineCourse, SubjectOutlineLesson } from "@shared/subject-outline.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { setTodayOverride, todayKey } from "../../core/today.js";
import { LearningProvider } from "../../core/settings/learning-context.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";
import { articleStrings } from "../../core/lesson-article/strings.js";

const TODAY = "2026-12-28";
const NOW = "2026-12-28T09:00:00.000Z";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  pathForFile: vi.fn(),
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  pathForFile: clientMock.pathForFile,
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

if (typeof Element.prototype.animate !== "function") {
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    commitStyles: vi.fn(),
    persist: vi.fn(),
    reverse: vi.fn(),
    updatePlaybackRate: vi.fn(),
    ready: Promise.resolve(),
    finished: Promise.resolve(),
    currentTime: 0,
    playState: "running",
    replaceState: "active",
    startTime: 0,
    timeline: null,
    effect: null,
    id: "",
    pending: false,
    playbackRate: 1,
    autoScroll: false,
    oncancel: null,
    onfinish: null,
    onremove: null,
    dispatchEvent: vi.fn(),
  })) as unknown as Element["animate"];
}

interface TeachCall {
  type: "canvas-teach";
  requestId: string;
  canvasId: string;
  materialId: string;
  sectionId: string;
  action: "next" | "prepare" | "stop";
  lesson?: string;
}

function sectionsDef(): Array<{ id: string; level: 1; title: string; from: number; to: number }> {
  return [
    { id: "s1", level: 1, title: "§5.1", from: 1, to: 10 },
    { id: "s2", level: 1, title: "§5.2", from: 11, to: 20 },
  ];
}

function materialNode(teach: Record<string, unknown> = {}): CanvasDocNode {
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
      sections: sectionsDef(),
      teach,
    },
  };
}

function lessonCard(
  id: string,
  section: string,
  over: {
    lesson?: string;
    n?: number;
    total?: number;
    title?: string;
    at?: string;
    x?: number;
    y?: number;
    material?: string;
    sourceTitle?: string;
  } = {},
): CanvasDocNode {
  const n = over.n ?? 1;
  const total = over.total ?? 2;
  const title = over.title ?? `卡${id}`;
  return {
    id,
    type: "text",
    x: over.x ?? 480,
    y: over.y ?? 0,
    width: 480,
    height: 80,
    text: `## ${title}`,
    xuegen: {
      kind: "card",
      card: { n, total, title, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: {
        material: over.material ?? "m1",
        section,
        title: over.sourceTitle ?? section,
      },
      at: over.at ?? NOW,
      ...(over.lesson === undefined ? {} : { lesson: over.lesson }),
    },
  };
}

function entry(
  course: string,
  lesson: string,
  sections: CanvasLessonSection[],
  topic = `${lesson} 主题`,
): CanvasLessonEntry {
  return { course, lesson, courseTitle: "离散数学", topic, sections, missing: [], at: NOW };
}

function targetCard(
  id: string,
  key: string,
  over: {
    n?: number;
    total?: number;
    title?: string;
    topic?: string;
    at?: string;
    x?: number;
    y?: number;
  } = {},
): CanvasDocNode {
  return lessonCard(id, key, {
    material: LESSON_TARGET,
    lesson: key,
    sourceTitle: over.topic ?? "环形队列",
    ...over,
  });
}

function courseDoc(over: {
  nodes?: CanvasDocNode[];
  learning?: string;
  lessons?: Record<string, CanvasLessonEntry>;
  plugins?: Record<string, boolean>;
  subject?: string | null;
  home?: boolean;
}): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: over.subject === undefined ? "subject-a" : over.subject, now: NOW });
  return {
    ...doc,
    nodes: over.nodes ?? [],
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      ...(over.home === false ? {} : { home: true as const }),
      ...(over.learning === undefined ? {} : { learning: over.learning }),
      ...(over.lessons === undefined ? {} : { lessons: over.lessons }),
      ...(over.plugins === undefined ? {} : { plugins: over.plugins }),
    },
  };
}

function outlineLesson(id: string, date: string, content = `Ch5 §5.4：${id} 主题`): SubjectOutlineLesson {
  return { id, date, plannedDate: date, done: false, content };
}

function todayLesson(id: string, date: string, content = `Ch5 §5.4：${id} 主题`): CourseTodayLesson {
  return { id, date, plannedDate: date, kind: "new", content, material: "书", doneWhen: "能讲", done: false };
}

let docs: Map<string, CanvasDoc>;
let outline: SubjectOutline;
let todayData: CourseToday[];
let lessonSections: Record<string, CanvasLessonSection[]>;
let lessonTopics: Record<string, string>;
let startLessonImpl: ((request: Record<string, unknown>) => Promise<unknown>) | null;
let sectionLessonsImpl: ((request: Record<string, unknown>) => Promise<unknown>) | null;

function setupCourse(ids: string[] = ["D9", "D10"], current = "D9"): void {
  const lessons = ids.map((id, index) =>
    outlineLesson(id, id === current ? TODAY : `2026-12-${String(20 + index).padStart(2, "0")}`),
  );
  const course: SubjectOutlineCourse = {
    slug: "math",
    title: "离散数学",
    book: null,
    lessons,
    overview: null,
    skips: [],
  };
  outline = { subject: { id: "subject-a", title: "离散数学" }, courses: [course], concepts: [] };
  const currentLesson = lessons.find((item) => item.id === current) ?? lessons[0]!;
  const today = todayLesson(currentLesson.id, currentLesson.date, currentLesson.content);
  todayData = [
    {
      slug: "math",
      title: "离散数学",
      hasSchedule: true,
      archived: false,
      todayLesson: today,
      nextLesson: today,
      defaultLesson: today,
      upcoming: null,
      plannedToday: [],
      overdue: [],
      doneLessons: [],
    },
  ];
}

function listItem(id: string, doc: CanvasDoc): CanvasListItem {
  return {
    id,
    title: doc.xuegen.title,
    subject: doc.xuegen.subject,
    type: "note",
    ...(doc.xuegen.home === true ? { home: true as const } : {}),
    created: NOW,
    updated: NOW,
    worked: NOW,
    nodes: doc.nodes.length,
  };
}

function startLessonDefault(request: Record<string, unknown>): Promise<unknown> {
  const id = request.id as string;
  const course = request.course as string;
  const lesson = request.lesson as string;
  const current = docs.get(id);
  if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
  const key = `${course}/${lesson}`;
  const previous = current.xuegen.lessons?.[key];
  const sections = previous?.sections ?? lessonSections[key] ?? [];
  const topic = previous?.topic ?? lessonTopics[key] ?? `${lesson} 主题`;
  const nextEntry = previous ?? entry(course, lesson, sections, topic);
  docs.set(id, {
    ...current,
    xuegen: {
      ...current.xuegen,
      learning: key,
      lessons: { ...(current.xuegen.lessons ?? {}), [key]: nextEntry },
    },
  });
  return Promise.resolve({
    ok: true,
    data: { course, lesson, topic: nextEntry.topic, sections: nextEntry.sections, missing: nextEntry.missing },
  });
}

beforeEach(() => {
  setTodayOverride(TODAY);
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetReviewStore();
  docs = new Map();
  lessonSections = {};
  lessonTopics = {};
  startLessonImpl = null;
  sectionLessonsImpl = null;
  window.localStorage.clear();
  setupCourse();
  clientMock.data.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: [...docs.entries()].map(([id, doc]) => listItem(id, doc)) });
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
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
    if (kind === "canvas.startLesson") {
      const impl = startLessonImpl ?? startLessonDefault;
      return impl(request);
    }
    if (kind === "canvas.sectionLessons") {
      if (sectionLessonsImpl !== null) return sectionLessonsImpl(request);
      return Promise.resolve({ ok: true, data: { exact: null, options: [] } });
    }
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: outline });
    if (kind === "course.today") return Promise.resolve({ ok: true, data: todayData });
    if (kind === "material.open") return Promise.resolve({ ok: true, data: { file: request.file } });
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
  setTodayOverride(null);
  window.localStorage.clear();
});

function pageElement(
  id: string,
  overrides: Partial<CanvasPageProps> = {},
  learning: { ahead?: boolean; review?: boolean } = { ahead: false },
) {
  const doc = docs.get(id);
  return (
    <LearningProvider settings={learning} update={() => undefined}>
      <CanvasPage
        canvasId={id}
        items={doc === undefined ? [] : [listItem(id, doc)]}
        create={vi.fn(async () => null)}
        rename={vi.fn(async () => true)}
        onOpen={vi.fn()}
        onStudyCourse={vi.fn()}
        agentReady
        {...overrides}
      />
    </LearningProvider>
  );
}

function renderPage(
  id: string,
  overrides: Partial<CanvasPageProps> = {},
  learning: { ahead?: boolean; review?: boolean } = { ahead: false },
) {
  return render(pageElement(id, overrides, learning));
}

function lineGroup(): HTMLElement {
  return screen.getByRole("group", { name: courseLineStrings.label });
}

function teachCalls(): TeachCall[] {
  return clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((message) => message?.type === "canvas-teach")
    .map((message) => message as unknown as TeachCall);
}

function startCalls(): Array<Record<string, unknown>> {
  return clientMock.data.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((request) => request.kind === "canvas.startLesson");
}

function replyTeach(
  requestId: string,
  reply: { ok: true; nodeId?: string; done: boolean } | { ok: false; error: string },
): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "canvas-teach-reply", requestId, ...reply });
    }
  });
}

interface ReviewCall {
  type: "canvas-review";
  requestId: string;
  canvasId: string;
  nodeId: string;
  action: "check" | "fix" | "keep";
}

function reviewCalls(): ReviewCall[] {
  return clientMock.send.mock.calls
    .map((call) => call[0] as Record<string, unknown>)
    .filter((message) => message?.type === "canvas-review")
    .map((message) => message as unknown as ReviewCall);
}

function replyReview(
  requestId: string,
  reply:
    | { ok: true; review?: unknown; before?: unknown }
    | { ok: false; error: string },
): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "canvas-review-reply", requestId, ...reply });
    }
  });
}

function reviewOf(
  verdict: "ok" | "doubt" | "unchecked",
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    verdict,
    issues: verdict === "doubt" ? [{ claim: "卡里那句", book: "原书写法", fix: "改成原书" }] : [],
    model: "m",
    same: false,
    ...over,
  };
}

function withReview(id: string, cardId: string, review: unknown): void {
  const doc = docs.get(id)!;
  docs.set(id, {
    ...doc,
    nodes: doc.nodes.map((node) =>
      node.id === cardId
        ? { ...node, xuegen: { ...node.xuegen, review } }
        : node,
    ),
  });
}

function setView(id: string, view: { x: number; y: number; scale: number }): void {
  window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify(view));
}

function savedView(id: string): { x: number; y: number; scale: number } {
  return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
    x: number;
    y: number;
    scale: number;
  };
}

function addCard(id: string, card: CanvasDocNode, materialTeach?: Record<string, unknown>): void {
  const doc = docs.get(id)!;
  const nodes = [...doc.nodes.filter((node) => node.id !== card.id), card];
  const nextNodes = materialTeach === undefined
    ? nodes
    : nodes.map((node) => (node.id === "m1" ? { ...node, xuegen: { ...node.xuegen, teach: materialTeach } } : node));
  docs.set(id, { ...doc, nodes: nextNodes });
}
function addLessonCard(
  id: string,
  card: CanvasDocNode,
  key: string,
  teach?: CanvasLessonEntry["teach"],
): void {
  const doc = docs.get(id)!;
  const nodes = [...doc.nodes.filter((node) => node.id !== card.id), card];
  const entry = doc.xuegen.lessons?.[key];
  docs.set(id, {
    ...doc,
    nodes,
    xuegen: {
      ...doc.xuegen,
      ...(entry !== undefined && teach !== undefined
        ? { lessons: { ...doc.xuegen.lessons, [key]: { ...entry, teach } } }
        : {}),
    },
  });
}

async function clickStudy(): Promise<void> {
  const group = await screen.findByRole("group", { name: courseLineStrings.label });
  await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.studyLesson }));
}

describe("CanvasPage 学这节在画布上讲", () => {
  it("学这节发 startLesson 和带 lesson 的 next，不进旧上课，卡出来后顶上写第 1 张", async () => {
    const onStudyCourse = vi.fn();
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    const { container } = renderPage("a", { onStudyCourse });
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.next);
    expect(group.textContent).toContain("D9");
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toEqual({
      kind: "canvas.startLesson",
      id: "a",
      course: "math",
      lesson: "D9",
      today: todayKey(),
    });
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    const next = teachCalls().find((call) => call.action === "next")!;
    expect(next).toMatchObject({
      canvasId: "a",
      materialId: "m1",
      sectionId: "s1",
      action: "next",
      lesson: "math/D9",
    });
    expect(onStudyCourse).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-canvas-page")).not.toBeNull();
    expect(lineGroup().textContent).toContain(courseLineStrings.learning);
    expect(lineGroup().textContent).toContain("D9 主题");
    await waitFor(() => expect(lineGroup().textContent).toContain("在写第 1 张"));
    expect(container.querySelector("[data-teach-slot]")).not.toBeNull();
    addCard(
      "a",
      lessonCard("c1", "s1", { lesson: "math/D9", n: 1, total: 2, at: "2026-12-28T09:01:00.000Z" }),
      { s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c1", done: false });
    await waitFor(() => expect(lineGroup().textContent).toContain("第 1 张"));
    expect(lineGroup().textContent).not.toContain("在写");
    const slot = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-node-slot="c1"]');
      if (found === null) throw new Error("no card");
      return found;
    });
    expect(slot.textContent).toContain("D9 · §5.1 · 第 1 / 2 张");
  });

  it("一节课两个小节按顺序讲完，最近那张给讲下一张，全讲完写 D9 讲完了", async () => {
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1, at: "2026-12-28T09:00:00.000Z" }),
        ],
        learning: key,
        lessons: {
          [key]: entry("math", "D9", [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ]),
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toContain("第 1 张");
    expect(container.textContent).not.toContain("这一节讲完了");
    const slot1 = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    await userEvent.click(within(slot1).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().find((call) => call.action === "next")!;
    expect(next).toMatchObject({ sectionId: "s2", lesson: key });
    expect(container.querySelector("[data-teach-slot]")).not.toBeNull();
    addCard(
      "a",
      lessonCard("c2", "s2", { lesson: key, n: 1, total: 1, at: "2026-12-28T09:02:00.000Z" }),
      {
        s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        s2: { status: "done", plan: [{ title: "B" }], cards: ["c2"] },
      },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toContain("讲完了");
    const slot2 = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    expect(slot2.textContent).toContain("D9 讲完了");
    expect(slot2.textContent).not.toContain("讲下一张");
  });

  it("学 D9 两张、D10 一张后换回 D9 点学这节：不再发 next，移到 D9 最后一张，顶上写第 2 张，D10 的卡还在", async () => {
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1", "c2"] },
            s2: { status: "done", plan: [{ title: "C" }], cards: ["c3"] },
          }),
          lessonCard("c1", "s1", { lesson: "math/D9", n: 1, total: 3, at: "2026-12-28T09:00:00.000Z", x: 480, y: 0 }),
          lessonCard("c2", "s1", { lesson: "math/D9", n: 2, total: 3, at: "2026-12-28T09:01:00.000Z", x: 480, y: 1200 }),
          lessonCard("c3", "s2", { lesson: "math/D10", n: 1, total: 1, at: "2026-12-28T09:02:00.000Z", x: 1100, y: 0 }),
        ],
        learning: "math/D10",
        lessons: {
          "math/D9": entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]),
          "math/D10": entry("math", "D10", [{ material: "m1", section: "s2", label: "§5.2" }]),
        },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡c3");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: /D9/ }));
    await waitFor(() => expect(lineGroup().textContent).toContain("D9"));
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toMatchObject({ course: "math", lesson: "D9" });
    await waitFor(() => expect(lineGroup().textContent).toContain("第 2 张"));
    await waitFor(() => expect(savedView("a").y).toBeLessThan(0));
    expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(0);
    expect(container.querySelector('[data-node-slot="c3"]')).not.toBeNull();
    expect(lineGroup().textContent).toContain(courseLineStrings.learning);
  });

  it("离开画布再回来，顶上和卡都一样，没有新的模型请求", async () => {
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
        learning: key,
        lessons: { [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    const first = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    const topBefore = lineGroup().textContent;
    const headBefore = first.container.querySelector('[data-node-slot="c1"] .bear-lesson-label')?.textContent;
    expect(topBefore).toContain("第 1 张");
    expect(headBefore).toContain("D9 · §5.1 · 第 1 / 2 张");
    first.unmount();
    clientMock.send.mockClear();
    renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toBe(topBefore);
    expect(screen.getByText(headBefore!)).toBeTruthy();
    expect(teachCalls()).toHaveLength(0);
  });

  it("停下收掉占位卡和在写，发 stop；再点学这节只再发一次 next；讲下一张在等时停下也一样", async () => {
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    docs.set(
      "a",
      courseDoc({
        nodes: [materialNode()],
        learning: "math/D9",
        lessons: { "math/D9": entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    const first = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    await waitFor(() => expect(lineGroup().textContent).toContain("在写第 1 张"));
    expect(first.container.querySelector("[data-teach-slot]")).not.toBeNull();
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.stop }));
    expect(teachCalls().filter((call) => call.action === "stop")).toHaveLength(1);
    expect(first.container.querySelector("[data-teach-slot]")).toBeNull();
    expect(lineGroup().textContent).not.toContain("在写");
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(2));
    first.unmount();
    cleanup();
    resetTeachStore();
    clientMock.send.mockClear();
    docs.set(
      "b",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: "math/D9", n: 1, total: 2 }),
        ],
        learning: "math/D9",
        lessons: { "math/D9": entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    const second = renderPage("b");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(second.container.querySelector<HTMLElement>('[data-node-slot="c1"]')!).getByRole("button", { name: "讲下一张" }));
    await waitFor(() => expect(lineGroup().textContent).toContain("在写第 2 张"));
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.stop }));
    expect(teachCalls().filter((call) => call.action === "stop")).toHaveLength(1);
    expect(lineGroup().textContent).not.toContain("在写");
    expect(within(second.container.querySelector<HTMLElement>('[data-node-slot="c1"]')!).getByRole("button", { name: "讲下一张" })).toBeTruthy();
  });

  it("没有书的课点学这节按主题讲：发目标课次的 next，不进旧上课，占位和卡头卡底都写没有对上原书", async () => {
    setupCourse(["D2"], "D2");
    lessonTopics["math/D2"] = "环形队列";
    lessonSections["math/D2"] = [];
    docs.set("a", courseDoc({ nodes: [] }));
    const onStudyCourse = vi.fn();
    const { container } = renderPage("a", { onStudyCourse });
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    const next = teachCalls().find((call) => call.action === "next")!;
    expect(next).toMatchObject({
      canvasId: "a",
      materialId: LESSON_TARGET,
      sectionId: "math/D2",
      lesson: "math/D2",
      action: "next",
    });
    expect(onStudyCourse).not.toHaveBeenCalled();
    await waitFor(() => expect(lineGroup().textContent).toContain("在写第 1 张"));
    const skeleton = container.querySelector<HTMLElement>("[data-teach-slot]");
    expect(skeleton?.textContent).toContain("D2 · 在写第 1 张…");
    addLessonCard(
      "a",
      targetCard("c1", "math/D2", { n: 1, total: 2, topic: "环形队列", at: "2026-12-28T09:01:00.000Z" }),
      "math/D2",
      { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"], tone: 1 },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c1", done: false });
    await waitFor(() => expect(container.querySelector('[data-node-slot="c1"]')).not.toBeNull());
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(slot.querySelector(".bear-lesson-label")?.textContent).toBe(
      "D2 · 环形队列 · 第 1 / 2 张 · 没有对上原书",
    );
    expect(slot.textContent).toContain("按这节的主题讲的，没有原书可以核对");
    expect(slot.textContent).not.toContain("看原书");
    expect(slot.textContent).not.toContain("p.");
    expect(lineGroup().textContent).toContain("第 1 张");
  });

  it("讲到第 2 张换一节再回来点学这节，只移到第 2 张不再发请求；开始重写这个键进度还在", async () => {
    const key = "math/D2";
    setupCourse(["D2", "D3"], "D2");
    lessonTopics[key] = "环形队列";
    lessonTopics["math/D3"] = "链表";
    lessonSections[key] = [];
    lessonSections["math/D3"] = [];
    docs.set(
      "a",
      courseDoc({
        nodes: [
          targetCard("c1", key, { n: 1, total: 3, topic: "环形队列", at: "2026-12-28T09:00:00.000Z", x: 0, y: 0 }),
          targetCard("c2", key, { n: 2, total: 3, topic: "环形队列", at: "2026-12-28T09:01:00.000Z", x: 0, y: 300 }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1", "c2"], tone: 1 },
          },
          "math/D3": entry("math", "D3", [], "链表"),
        },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toContain("第 2 张");
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu1 = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu1).getByRole("button", { name: /D3/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    await waitFor(() => expect(teachCalls().find((call) => call.sectionId === "math/D3")).toBeTruthy());
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu2 = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu2).getByRole("button", { name: /D2/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(2));
    await waitFor(() => expect(lineGroup().textContent).toContain("第 2 张"));
    expect(teachCalls().filter((call) => call.action === "next" && call.lesson === key)).toHaveLength(0);
    expect(docs.get("a")?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1", "c2"]);
    expect(container.querySelector('[data-node-slot="c1"]')).not.toBeNull();
    expect(container.querySelector('[data-node-slot="c2"]')).not.toBeNull();
  });

  it("没有书的课讲完，最近一张卡底写课次讲完了", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    docs.set(
      "a",
      courseDoc({
        nodes: [
          targetCard("c1", key, { n: 1, total: 2, topic: "环形队列", at: "2026-12-28T09:00:00.000Z", x: 0, y: 0 }),
          targetCard("c2", key, { n: 2, total: 2, topic: "环形队列", at: "2026-12-28T09:01:00.000Z", x: 0, y: 300 }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "done", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"], tone: 1 },
          },
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toContain("讲完了");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    expect(slot.textContent).toContain("D2 讲完了");
    expect(slot.textContent).not.toContain("讲下一张");
    expect(container.querySelector<HTMLElement>('[data-node-slot="c1"]')?.textContent).not.toContain("D2 讲完了");
  });

  it("没有书的课停下：发带课次的 stop，收掉占位和再写", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    lessonTopics[key] = "环形队列";
    lessonSections[key] = [];
    docs.set("a", courseDoc({ nodes: [] }));
    const { container } = renderPage("a");
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    await waitFor(() => expect(lineGroup().textContent).toContain("在写第 1 张"));
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.stop }));
    const stop = teachCalls().find((call) => call.action === "stop");
    expect(stop).toMatchObject({ materialId: LESSON_TARGET, sectionId: key, lesson: key });
    expect(container.querySelector("[data-teach-slot]")).toBeNull();
    expect(lineGroup().textContent).not.toContain("在写");
  });

  it("书只对上一部分，讲完对上的小节后最近那张卡底写清没讲的小节", async () => {
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1 }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.2" }]),
            missing: ["§5.3"],
          },
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(slot.textContent).toContain("D9 讲完了 · §5.3 没对上原书，没讲");
  });

  it("后来课程补上了书，再点学这节走有书的路，之前按主题讲的卡还在", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    lessonTopics[key] = "环形队列";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode(),
          targetCard("cold", key, { n: 1, total: 1, topic: "环形队列", at: "2026-12-28T09:00:00.000Z", x: 516, y: 0 }),
        ],
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "done", plan: [{ title: "A" }], cards: ["cold"], tone: 1 },
          },
        },
      }),
    );
    startLessonImpl = (request) => {
      const id = request.id as string;
      const current = docs.get(id)!;
      const sections = [{ material: "m1", section: "s1", label: "§5.2" }];
      const previous = current.xuegen.lessons?.[key];
      docs.set(id, {
        ...current,
        xuegen: {
          ...current.xuegen,
          learning: key,
          lessons: {
            ...current.xuegen.lessons,
            [key]: { ...(previous ?? entry("math", "D2", sections, "环形队列")), sections },
          },
        },
      });
      return Promise.resolve({
        ok: true,
        data: { course: "math", lesson: "D2", topic: "环形队列", sections, missing: [] },
      });
    };
    const { container } = renderPage("a");
    await screen.findByText("卡cold");
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    const next = teachCalls().find((call) => call.action === "next")!;
    expect(next).toMatchObject({ materialId: "m1", sectionId: "s1", lesson: key });
    expect(container.querySelector('[data-node-slot="cold"]')).not.toBeNull();
  });

  it("没有资料节点的卡删掉再撤销，讲课进度跟着改回，再点讲下一张不重不漏", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    docs.set(
      "a",
      courseDoc({
        nodes: [
          targetCard("c1", key, { n: 1, total: 3, topic: "环形队列", at: "2026-12-28T09:00:00.000Z", x: 0, y: 0 }),
          targetCard("c2", key, { n: 2, total: 3, topic: "环形队列", at: "2026-12-28T09:01:00.000Z", x: 0, y: 300 }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1", "c2"], tone: 1 },
          },
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="c2"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((node) => node.id === "c2")).toBe(false));
    expect(docs.get("a")?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1"]);
    fireEvent.click(await screen.findByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((node) => node.id === "c2")).toBe(true));
    expect(docs.get("a")?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1", "c2"]);
    await screen.findByText("卡c2");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    await userEvent.click(within(slot).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().find((call) => call.action === "next");
    expect(next).toMatchObject({ materialId: LESSON_TARGET, sectionId: key, lesson: key, action: "next" });
    expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1);
    expect(docs.get("a")?.xuegen.lessons?.[key]?.teach?.cards).toEqual(["c1", "c2"]);
  });

  it("删掉讲解卡时后台写出了下一张，撤销把进度合在一起，再讲下一张编号不重", async () => {
    const key = "math/D9";
    setupCourse(["D9"], "D9");
    lessonSections[key] = [{ material: "m1", section: "s1", label: "§5.1" }];
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }],
              cards: ["c1", "c2"],
              tone: 1,
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 4, at: "2026-12-28T09:00:00.000Z" }),
          lessonCard("c2", "s1", { lesson: key, n: 2, total: 4, at: "2026-12-28T09:01:00.000Z" }),
        ],
        learning: key,
        lessons: { [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 1 });
    const { container } = renderPage("a");
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    const c2 = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    await userEvent.click(within(c2).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().find((call) => call.action === "next")!;
    fireEvent.click(c2.querySelector(".bear-node-head")!);
    fireEvent.keyDown(container.querySelector(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((node) => node.id === "c2")).toBe(false));
    expect(teachOfDoc().cards).toEqual(["c1"]);
    addCard(
      "a",
      lessonCard("c3", "s1", { lesson: key, n: 3, total: 4, at: "2026-12-28T09:02:00.000Z" }),
      { s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }], cards: ["c1", "c3"], tone: 1 } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c3", done: false });
    await screen.findByText("卡c3");
    fireEvent.click(await screen.findByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(docs.get("a")?.nodes.some((node) => node.id === "c2")).toBe(true));
    expect(teachOfDoc().cards).toEqual(["c1", "c2", "c3"]);
    const c3 = container.querySelector<HTMLElement>('[data-node-slot="c3"]')!;
    await userEvent.click(within(c3).getByRole("button", { name: "讲下一张" }));
    const finalNext = teachCalls().filter((call) => call.action === "next").at(-1)!;
    addCard(
      "a",
      lessonCard("c4", "s1", { lesson: key, n: 4, total: 4, at: "2026-12-28T09:03:00.000Z" }),
      { s1: { status: "done", plan: [{ title: "A" }, { title: "B" }, { title: "C" }, { title: "D" }], cards: ["c1", "c2", "c3", "c4"], tone: 1 } },
    );
    replyTeach(finalNext.requestId, { ok: true, nodeId: "c4", done: true });
    await screen.findByText("卡c4");
    const numbers = docs.get("a")!.nodes
      .filter((node) => node.xuegen.kind === "card")
      .map((node) => (node.xuegen.card as { n: number }).n)
      .sort((left, right) => left - right);
    expect(numbers).toEqual([1, 2, 3, 4]);
    function teachOfDoc(): { cards: string[] } {
      const material = docs.get("a")!.nodes.find((node) => node.id === "m1")!;
      return (material.xuegen.teach as { s1: { cards: string[] } }).s1;
    }
  });

  it("没有资料节点的卡远看照样显示标题和小结", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    docs.set(
      "a",
      courseDoc({
        nodes: [
          targetCard("c1", key, { n: 1, total: 1, topic: "环形队列", title: "数组首尾相接", at: "2026-12-28T09:00:00.000Z", y: 0 }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "done", plan: [{ title: "A" }], cards: ["c1"], tone: 1 },
          },
        },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 0.29 });
    const { container } = renderPage("a");
    await screen.findByText("数组首尾相接");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(slot.querySelector(".bear-lesson-far-title")?.getAttribute("data-title")).toBe("数组首尾相接");
    expect(slot.querySelector(".bear-lesson-far-summary")?.textContent).toContain("小结");
    expect(slot.querySelector(".bear-lesson-label")?.textContent).toBe(
      "D2 · 环形队列 · 第 1 / 1 张 · 没有对上原书",
    );
  });

  it("没有资料节点的卡也能整理重叠的卡", async () => {
    const key = "math/D2";
    setupCourse(["D2"], "D2");
    docs.set(
      "a",
      courseDoc({
        nodes: [
          targetCard("c1", key, { n: 1, total: 2, x: 0, y: 0, at: "2026-12-28T09:00:00.000Z" }),
          targetCard("c2", key, { n: 2, total: 2, x: 0, y: 40, at: "2026-12-28T09:01:00.000Z" }),
        ],
        learning: key,
        lessons: {
          [key]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"], tone: 1 },
          },
        },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 1 });
    renderPage("a");
    await screen.findByText("卡c2");
    const tidy = screen.getByRole("button", { name: canvasStrings.tidy }) as HTMLButtonElement;
    expect(tidy.disabled).toBe(false);
    await userEvent.click(tidy);
    await waitFor(() => {
      const nodes = docs.get("a")!.nodes;
      const first = nodes.find((node) => node.id === "c1")!;
      const second = nodes.find((node) => node.id === "c2")!;
      expect(first.y !== second.y || first.x !== second.x).toBe(true);
    });
  });

  it("startLesson 失败显示原因还在下一节，再点重发；连点两下只发一次", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    let calls = 0;
    startLessonImpl = () => {
      calls += 1;
      return Promise.resolve({ ok: false, code: "script-failed", error: "课程页读不到" });
    };
    renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    const study = within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson });
    fireEvent.click(study);
    fireEvent.click(study);
    await waitFor(() => expect(calls).toBe(1));
    expect(await screen.findByText("课程页读不到")).toBeTruthy();
    expect(lineGroup().textContent).toContain(courseLineStrings.next);
    await waitFor(() => expect((within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson }) as HTMLButtonElement).disabled).toBe(false));
    await clickStudy();
    await waitFor(() => expect(calls).toBe(2));
  });

  it("等 startLesson 时切到别的画布，旧结果不在新画布上开讲", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    docs.set("b", courseDoc({ nodes: [materialNode()] }));
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    let resolveStart!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveStart = resolve;
    });
    startLessonImpl = () => pending;
    const view = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    view.rerender(pageElement("b"));
    await screen.findByRole("group", { name: courseLineStrings.label });
    await act(async () => {
      resolveStart({
        ok: true,
        data: {
          course: "math",
          lesson: "D9",
          topic: "D9 主题",
          sections: [{ material: "m1", section: "s1", label: "§5.1" }],
          missing: [],
        },
      });
      await pending;
    });
    expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(0);
    expect(docs.get("b")?.xuegen.learning).toBeUndefined();
  });

  it("已经用讲这节讲过的小节跳过，从下一个小节开始", async () => {
    const key = "math/D9";
    lessonSections[key] = [];
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
          }),
          lessonCard("c1", "s1", { n: 1, total: 1 }),
        ],
        learning: key,
        lessons: {
          [key]: entry("math", "D9", [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ]),
        },
      }),
    );
    renderPage("a");
    await screen.findByText("卡c1");
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    expect(teachCalls().find((call) => call.action === "next")).toMatchObject({
      sectionId: "s2",
      lesson: key,
    });
  });

  function sectionRow(container: HTMLElement, title: string): HTMLElement {
    return Array.from(container.querySelectorAll<HTMLElement>(".bear-mat-sec")).find(
      (item) => item.querySelector(".bear-mat-sec-title")?.textContent === title,
    )!;
  }

  it("不在课次的小节正好对上某节：先出占位卡，走 startLesson 再带课次键讲", async () => {
    const key = "math/D10";
    lessonSections[key] = [{ material: "m1", section: "s2", label: "§5.2" }];
    lessonTopics[key] = "D10 主题";
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    let resolveLessons!: (value: unknown) => void;
    sectionLessonsImpl = () =>
      new Promise((resolve) => {
        resolveLessons = resolve;
      });
    const { container } = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(sectionRow(container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(() => expect(sectionLessonsImpl).not.toBeNull());
    expect(container.querySelector("[data-teach-slot]")).not.toBeNull();
    act(() => {
      resolveLessons({ ok: true, data: { learned: false, exact: { course: "math", lesson: "D10" }, options: [] } });
    });
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toMatchObject({ course: "math", lesson: "D10" });
    await waitFor(() =>
      expect(teachCalls().find((call) => call.action === "next")).toMatchObject({
        materialId: "m1",
        sectionId: "s2",
        lesson: "math/D10",
      }),
    );
    await waitFor(() => expect(docs.get("a")?.xuegen.learning).toBe("math/D10"));
    expect(docs.get("a")?.xuegen.free).toBeUndefined();
  });

  it("重看已经学过的小节：照讲，不设 free", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    sectionLessonsImpl = () => Promise.resolve({ ok: true, data: { learned: true, exact: null, options: [] } });
    const { container } = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(sectionRow(container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(() =>
      expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s2")).toBeDefined(),
    );
    expect(startCalls()).toHaveLength(0);
    expect(docs.get("a")?.xuegen.free).toBeUndefined();
    expect(teachCalls().find((call) => call.action === "next")).not.toHaveProperty("lesson");
  });

  it("对不上时照讲，并把 free 设成这一小节；点别的小节换成新的", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    const { container } = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(sectionRow(container, "§5.1").querySelector(".bear-mat-act--hover")!);
    await waitFor(() =>
      expect(docs.get("a")?.xuegen.free).toMatchObject({
        material: "m1",
        section: "s1",
        label: "§5.1",
      }),
    );
    expect(teachCalls().find((call) => call.action === "next")).not.toHaveProperty("lesson");
    fireEvent.click(sectionRow(container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(() =>
      expect(docs.get("a")?.xuegen.free).toMatchObject({
        material: "m1",
        section: "s2",
        label: "§5.2",
      }),
    );
    expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s2")).not.toHaveProperty("lesson");
  });

  it("sectionLessons 请求失败或超过 3 秒：照讲并设 free", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    sectionLessonsImpl = () => Promise.resolve({ ok: false, code: "script-failed", error: "读不到" });
    const failed = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(sectionRow(failed.container, "§5.1").querySelector(".bear-mat-act--hover")!);
    await waitFor(() => expect(docs.get("a")?.xuegen.free?.section).toBe("s1"));
    await waitFor(() =>
      expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s1")).toBeDefined(),
    );
    failed.unmount();
    cleanup();
    resetTeachStore();
    docs = new Map();
    setupCourse();
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    sectionLessonsImpl = () => new Promise(() => undefined);
    const slow = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.click(sectionRow(slow.container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(
      () => expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s2")).toBeDefined(),
      { timeout: 4500 },
    );
    expect(docs.get("a")?.xuegen.free?.section).toBe("s2");
  }, 8000);

  it("没有科目或关了课程进度插件：不问 sectionLessons，也不设 free", async () => {
    docs.set("a", courseDoc({ subject: null, nodes: [materialNode()] }));
    const own = renderPage("a");
    await screen.findByText("§5.2");
    fireEvent.click(sectionRow(own.container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(() =>
      expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s2")).toBeDefined(),
    );
    expect(
      clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.sectionLessons"),
    ).toBe(false);
    expect(docs.get("a")?.xuegen.free).toBeUndefined();
    own.unmount();
    cleanup();
    resetTeachStore();
    docs = new Map();
    clientMock.data.mockClear();
    setupCourse();
    docs.set("a", courseDoc({ plugins: { course: false }, nodes: [materialNode()] }));
    const off = renderPage("a");
    await screen.findByText("§5.2");
    fireEvent.click(sectionRow(off.container, "§5.2").querySelector(".bear-mat-act--hover")!);
    await waitFor(() =>
      expect(teachCalls().find((call) => call.action === "next" && call.sectionId === "s2")).toBeDefined(),
    );
    expect(
      clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.sectionLessons"),
    ).toBe(false);
    expect(docs.get("a")?.xuegen.free).toBeUndefined();
  });

  it("直接点课本里不在课次的小节讲这节，请求不带 lesson，卡头照旧，顶上张数不变", async () => {
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
        learning: key,
        lessons: { [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(lineGroup().textContent).toContain("第 1 张");
    const row = Array.from(container.querySelectorAll<HTMLElement>(".bear-mat-sec")).find(
      (item) => item.querySelector(".bear-mat-sec-title")?.textContent === "§5.2",
    )!;
    fireEvent.click(row.querySelector(".bear-mat-act--hover")!);
    await waitFor(() => expect(teachCalls().find((call) => call.action === "next")).toBeDefined());
    const request = teachCalls().find((call) => call.action === "next")!;
    expect(request.sectionId).toBe("s2");
    expect(request).not.toHaveProperty("lesson");
    addCard(
      "a",
      lessonCard("c2", "s2", { n: 1, total: 2, sourceTitle: "§5.2" }),
      {
        s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
        s2: { status: "teaching", plan: [{ title: "C" }, { title: "D" }], cards: ["c2"] },
      },
    );
    replyTeach(request.requestId, { ok: true, nodeId: "c2", done: false });
    await screen.findByText("卡c2");
    await screen.findByRole("group", { name: courseLineStrings.label });
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c2"]')!;
    expect(slot.textContent).toContain("§5.2 · 第 1 / 2 张");
    expect(slot.textContent).not.toContain("D9 ·");
    expect(lineGroup().textContent).toContain("第 1 张");
  });

  it.each([false, true])("写好的卡落在占位卡以外的地方，画面跟过去；用户动过画布就只提示（动过：%s）", async (moved) => {
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    setView("a", { x: 0, y: 0, scale: 0.17 });
    const { container } = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickStudy();
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    await waitFor(() => expect(world.style.transform).toContain("scale(1)"));
    const next = teachCalls().find((call) => call.action === "next")!;
    if (moved) fireEvent.wheel(container.querySelector(".bear-canvas")!, { deltaY: 40 });
    if (moved) await waitFor(() => expect(savedView("a").y).toBeLessThan(64));
    const before = savedView("a").y;
    addCard(
      "a",
      lessonCard("c1", "s1", { lesson: "math/D9", y: 3000 }),
      { s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c1", done: false });
    await screen.findByText("卡c1");
    if (moved) {
      await screen.findByText(canvasStrings.teachNextReady);
      expect(savedView("a").y).toBe(before);
    } else {
      await waitFor(() => expect(savedView("a").y).toBeLessThan(-2000));
    }
  });

  it("画布缩到 17% 时点学这节放大到 100%，80% 时缩放不变", async () => {
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [materialNode()],
        learning: key,
        lessons: { [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    setView("a", { x: 0, y: 0, scale: 0.17 });
    const first = renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    await waitFor(() => expect(savedView("a").scale).toBe(1));
    first.unmount();
    cleanup();
    resetTeachStore();
    clientMock.send.mockClear();
    docs.set(
      "b",
      courseDoc({
        nodes: [materialNode()],
        learning: key,
        lessons: { [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]) },
      }),
    );
    setView("b", { x: 0, y: 0, scale: 0.8 });
    renderPage("b");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickStudy();
    await waitFor(() => expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(1));
    expect(savedView("b").scale).toBe(0.8);
    const slot = document.querySelector<HTMLElement>("[data-teach-slot]");
    const top = Number.parseFloat(slot?.style.top ?? "NaN");
    await waitFor(() => expect(savedView("b").y + top * 0.8).toBeCloseTo(64, 0));
  });

  it.each(["L03", "第 3 讲"])("换课次编号 %s 时卡头和顶上都写对", async (lessonId) => {
    const key = `math/${lessonId}`;
    setupCourse([lessonId], lessonId);
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
        learning: key,
        lessons: { [key]: entry("math", lessonId, [{ material: "m1", section: "s1", label: "§5.2" }]) },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(container.querySelector(".bear-lesson-label")?.textContent).toBe(`${lessonId} · §5.2 · 第 1 / 2 张`);
    expect(lineGroup().textContent).toContain(lessonId);
    expect(lineGroup().textContent).toContain("第 1 张");
  });

  it("不属于在学课次的卡仍按课次写卡头，但讲完了和跨小节只看在学的那节", async () => {
    const key = "math/D10";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s2: { status: "done", plan: [{ title: "A" }], cards: ["c10"] },
          }),
          lessonCard("c10", "s2", { lesson: key, n: 1, total: 1, sourceTitle: "§5.2" }),
        ],
        learning: "math/D9",
        lessons: {
          "math/D9": entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]),
          [key]: entry("math", "D10", [{ material: "m1", section: "s2", label: "§5.2" }]),
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c10");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c10"]')!;
    expect(slot.querySelector(".bear-lesson-label")?.textContent).toBe("D10 · §5.2 · 第 1 / 1 张");
    expect(slot.textContent).toContain("这一节讲完了");
    expect(slot.textContent).not.toContain("D10 讲完了");
  });

  it("学 D9 后换 D10，D9 的卡头仍是 D9 · §5.2", async () => {
    const key = "math/D9";
    lessonSections[key] = [{ material: "m1", section: "s1", label: "§5.2" }];
    lessonSections["math/D10"] = [];
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
        learning: key,
        lessons: {
          [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.2" }]),
          "math/D10": entry("math", "D10", []),
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: /D10/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(startCalls()[0]).toMatchObject({ course: "math", lesson: "D10" });
    await waitFor(() => expect(lineGroup().textContent).toContain("D10"));
    const slot = container.querySelector<HTMLElement>('[data-node-slot="c1"]')!;
    expect(slot.querySelector(".bear-lesson-label")?.textContent).toBe("D9 · §5.2 · 第 1 / 2 张");
  });

  it("在学 D9 时点 D10 卡上的讲下一张，请求带 D10 的键；没有课次的卡请求不带", async () => {
    const d9 = "math/D9";
    const d10 = "math/D10";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
            s2: { status: "teaching", plan: [{ title: "C" }, { title: "D" }], cards: ["c10"] },
          }),
          lessonCard("c1", "s1", { lesson: d9, n: 1, total: 2 }),
          lessonCard("c10", "s2", { lesson: d10, n: 1, total: 2 }),
        ],
        learning: d9,
        lessons: {
          [d9]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]),
          [d10]: entry("math", "D10", [{ material: "m1", section: "s2", label: "§5.2" }]),
        },
      }),
    );
    const first = renderPage("a");
    await screen.findByText("卡c10");
    await userEvent.click(
      within(first.container.querySelector<HTMLElement>('[data-node-slot="c10"]')!).getByRole("button", {
        name: "讲下一张",
      }),
    );
    expect(teachCalls().find((call) => call.action === "next")).toMatchObject({
      sectionId: "s2",
      lesson: d10,
    });
    first.unmount();
    cleanup();
    resetTeachStore();
    clientMock.send.mockClear();
    docs.set(
      "b",
      courseDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
            s2: { status: "teaching", plan: [{ title: "C" }, { title: "D" }], cards: ["c20"] },
          }),
          lessonCard("c1", "s1", { lesson: d9, n: 1, total: 2 }),
          lessonCard("c20", "s2", { n: 1, total: 2, sourceTitle: "§5.2" }),
        ],
        learning: d9,
        lessons: {
          [d9]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]),
          [d10]: entry("math", "D10", [{ material: "m1", section: "s2", label: "§5.2" }]),
        },
      }),
    );
    const second = renderPage("b");
    await screen.findByText("卡c20");
    const slot = second.container.querySelector<HTMLElement>('[data-node-slot="c20"]')!;
    expect(slot.querySelector(".bear-lesson-label")?.textContent).toBe("§5.2 · 第 1 / 2 张");
    await userEvent.click(within(slot).getByRole("button", { name: "讲下一张" }));
    const plain = teachCalls().find((call) => call.action === "next")!;
    expect(plain.sectionId).toBe("s2");
    expect(plain).not.toHaveProperty("lesson");
  });

  it("关掉课程进度插件，顶上没有但卡上照样把课讲完；关掉讲课插件，顶上按钮不能点并说明原因", async () => {
    const key = "math/D9";
    docs.set(
      "a",
      courseDoc({
        nodes: [
          materialNode({ s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1 }),
        ],
        learning: key,
        lessons: {
          [key]: entry("math", "D9", [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ]),
        },
        plugins: { course: false },
      }),
    );
    const { container, unmount } = renderPage("a");
    await screen.findByText("卡c1");
    expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull();
    await userEvent.click(within(container.querySelector<HTMLElement>('[data-node-slot="c1"]')!).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().find((call) => call.action === "next")!;
    expect(next).toMatchObject({ sectionId: "s2", lesson: key });
    addCard(
      "a",
      lessonCard("c2", "s2", { lesson: key, n: 1, total: 1, at: "2026-12-28T09:05:00.000Z" }),
      {
        s1: { status: "done", plan: [{ title: "A" }], cards: ["c1"] },
        s2: { status: "done", plan: [{ title: "B" }], cards: ["c2"] },
      },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    await screen.findByText("卡c2");
    expect(container.querySelector('[data-node-slot="c2"]')?.textContent).toContain("D9 讲完了");
    unmount();
    cleanup();
    resetTeachStore();
    clientMock.send.mockClear();
    docs.set(
      "b",
      courseDoc({
        nodes: [materialNode()],
        plugins: { teach: false },
      }),
    );
    renderPage("b");
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    const study = within(group).getByRole("button", { name: courseLineStrings.studyLesson }) as HTMLButtonElement;
    expect(study.disabled).toBe(true);
    expect(study.getAttribute("title")).toBe("先在插件里打开讲课");
    fireEvent.click(study);
    expect(startCalls()).toHaveLength(0);
  });
});

describe("CanvasPage 讲完的卡对照原书", () => {
  const key = "math/D9";

  function lessonDoc(over: {
    nodes: CanvasDocNode[];
    learning?: string;
    lessons?: Record<string, CanvasLessonEntry>;
  }): CanvasDoc {
    return courseDoc({
      nodes: over.nodes,
      learning: over.learning ?? key,
      lessons: over.lessons ?? {
        [key]: entry("math", "D9", [{ material: "m1", section: "s1", label: "§5.1" }]),
      },
    });
  }

  function slotOf(container: HTMLElement, id: string): HTMLElement {
    return container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`)!;
  }

  async function releaseNextCard(
    container: HTMLElement,
    options: { done?: boolean; card?: CanvasDocNode; teach?: Record<string, unknown> } = {},
  ): Promise<{ next: TeachCall; card: CanvasDocNode }> {
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    const card =
      options.card ??
      lessonCard("c2", "s1", { lesson: key, n: 2, total: 2, at: "2026-12-28T09:03:00.000Z" });
    addCard(
      "a",
      card,
      options.teach ?? {
        s1: {
          status: "teaching",
          plan: [{ title: "A" }, { title: "B" }],
          cards: ["c1", card.id],
        },
      },
    );
    replyTeach(next.requestId, { ok: true, nodeId: card.id, done: options.done ?? true });
    return { next, card };
  }

  it("讲出一张带课次的卡自动发一次 check，审完在卡底写已对照，讲下一张不等审稿", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }, { title: "C" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 3 }),
        ],
      }),
    );
    const { container } = renderPage("a", {}, { ahead: true });
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    const card = lessonCard("c2", "s1", { lesson: key, n: 2, total: 3 });
    addCard(
      "a",
      card,
      { s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }, { title: "C" }], cards: ["c1", "c2"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: false });
    await waitFor(() => expect(reviewCalls()).toHaveLength(1));
    expect(reviewCalls()[0]).toMatchObject({ canvasId: "a", nodeId: "c2", action: "check" });
    await waitFor(() => expect(slotOf(container, "c2").textContent).toContain(articleStrings.reviewing));
    const prepare = teachCalls().find((call) => call.action === "prepare");
    expect(prepare).toBeTruthy();
    replyTeach(prepare!.requestId, { ok: true, done: false });
    expect(reviewCalls()).toHaveLength(1);
    const nextButton = within(slotOf(container, "c2")).getByRole("button", { name: "讲下一张" }) as HTMLButtonElement;
    expect(nextButton.disabled).toBe(false);
    await userEvent.click(nextButton);
    expect(teachCalls().filter((call) => call.action === "next")).toHaveLength(2);
    const ok = reviewOf("ok");
    withReview("a", "c2", ok);
    replyReview(reviewCalls()[0]!.requestId, { ok: true, review: ok });
    await waitFor(() => expect(slotOf(container, "c2").textContent).toContain(articleStrings.reviewOk));
  });

  it("开关关着、没有课次、没有书的卡都不发 check", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
      }),
    );
    const off = renderPage("a", {}, { ahead: false, review: false });
    const offCard = lessonCard("c2", "s1", { lesson: key, n: 2, total: 2 });
    await releaseNextCard(off.container, { card: offCard });
    await screen.findByText("卡c2");
    expect(reviewCalls()).toHaveLength(0);
    off.unmount();
    cleanup();
    resetTeachStore();
    clientMock.send.mockClear();
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { n: 1, total: 2 }),
        ],
      }),
    );
    const plain = renderPage("a");
    const noLesson = lessonCard("c2", "s1", { n: 2, total: 2 });
    await releaseNextCard(plain.container, { card: noLesson });
    await screen.findByText("卡c2");
    expect(reviewCalls()).toHaveLength(0);
  });

  it("没有书的课次讲出来的卡不发 check", async () => {
    const noBookKey = "math/D2";
    docs.set(
      "a",
      courseDoc({
        nodes: [targetCard("c1", noBookKey, { n: 1, total: 2, topic: "环形队列" })],
        learning: noBookKey,
        lessons: {
          [noBookKey]: {
            ...entry("math", "D2", [], "环形队列"),
            teach: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
              tone: 1,
            },
          },
        },
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    const card = targetCard("c2", noBookKey, { n: 2, total: 2, topic: "环形队列" });
    addLessonCard("a", card, noBookKey, {
      status: "done",
      plan: [{ title: "A" }, { title: "B" }],
      cards: ["c1", "c2"],
      tone: 1,
    });
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    await screen.findByText("卡c2");
    expect(reviewCalls()).toHaveLength(0);
    expect(slotOf(container, "c2").textContent).not.toContain(articleStrings.reviewFailed);
  });

  it("卡底按结果写已对照、存疑点开、没对照原书带原因；远看不显示", async () => {
    const doubt = reviewOf("doubt", {
      issues: [
        { claim: "第一句", book: "原书一", fix: "改一" },
        { claim: "第二句", book: "原书二", fix: "改二" },
      ],
    });
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode(),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 4 }),
          lessonCard("c2", "s1", { lesson: key, n: 2, total: 4 }),
          lessonCard("c3", "s1", { lesson: key, n: 3, total: 4 }),
          lessonCard("c4", "s1", { lesson: key, n: 4, total: 4, title: "没审卡" }),
        ],
      }),
    );
    withReview("a", "c1", reviewOf("ok"));
    withReview("a", "c2", doubt);
    withReview("a", "c3", reviewOf("unchecked", { reason: "读不了原文" }));
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    expect(slotOf(container, "c1").textContent).toContain(articleStrings.reviewOk);

    const doubtSlot = slotOf(container, "c2");
    expect(doubtSlot.textContent).toContain(articleStrings.reviewDoubt(2));
    const doubtButton = within(doubtSlot).getByRole("button", { name: articleStrings.reviewDoubt(2) });
    await userEvent.click(doubtButton);
    expect(doubtSlot.textContent).toContain(articleStrings.doubtTitle);
    expect(doubtSlot.textContent).toContain("第一句");
    expect(doubtSlot.textContent).toContain("原书一");
    expect(doubtSlot.textContent).toContain("改一");
    expect(doubtSlot.textContent).toContain(articleStrings.bookSays);
    expect(doubtSlot.textContent).toContain(articleStrings.suggest);
    expect(within(doubtSlot).getByRole("button", { name: articleStrings.fix })).toBeTruthy();
    expect(within(doubtSlot).getByRole("button", { name: articleStrings.keep })).toBeTruthy();
    await userEvent.click(doubtButton);
    expect(doubtSlot.textContent).not.toContain(articleStrings.doubtTitle);

    const unchecked = slotOf(container, "c3").querySelector<HTMLElement>(".bear-lesson-review")!;
    expect(unchecked.textContent).toBe(articleStrings.reviewSkipped);
    expect(unchecked.getAttribute("title")).toBe("读不了原文");
    expect(slotOf(container, "c4").querySelector(".bear-lesson-review")).toBeNull();

    setView("a", { x: 0, y: 0, scale: 0.3 });
    cleanup();
    const far = renderPage("a");
    await screen.findByText("卡c1");
    expect(far.container.querySelector(".bear-lesson-review")).toBeNull();
  });

  it("存疑里的反引号和公式排版，原书自己带前缀时不重复", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode(),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1 }),
        ],
      }),
    );
    withReview(
      "a",
      "c1",
      reviewOf("doubt", {
        issues: [
          {
            claim: "看 `FailedValue X Y` 和 $a^2$",
            book: "原书：`FailedValue` 是 $x+1$",
            fix: "改成 `foo` 和 $y$",
          },
        ],
      }),
    );
    const { container } = renderPage("a");
    await screen.findByText("卡c1");
    await userEvent.click(
      within(slotOf(container, "c1")).getByRole("button", { name: articleStrings.reviewDoubt(1) }),
    );
    const item = slotOf(container, "c1").querySelector(".bear-article-doubt-item")!;
    expect(item.querySelectorAll("code").length).toBeGreaterThanOrEqual(3);
    expect(item.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(3);
    expect(item.textContent).not.toContain("`");
    expect(item.textContent).not.toContain("$");
    expect(item.textContent).not.toContain("原书：原书：");
  });

  it("没审成显示按钮，点了重审；中途最小化再开不转也不重审", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
      }),
    );
    const first = renderPage("a", {}, { ahead: false });
    await releaseNextCard(first.container);
    await waitFor(() => expect(reviewCalls()).toHaveLength(1));
    replyReview(reviewCalls()[0]!.requestId, { ok: false, error: "模型坏了" });
    const failed = await waitFor(() => {
      const button = within(slotOf(first.container, "c2")).getByRole("button", {
        name: articleStrings.reviewFailed,
      });
      return button;
    });
    expect(failed.getAttribute("title")).toContain("模型坏了");
    expect(failed.getAttribute("title")).toContain(articleStrings.reviewFailedTitle);
    await userEvent.click(failed);
    expect(reviewCalls()).toHaveLength(2);
    expect(reviewCalls()[1]).toMatchObject({ action: "check", nodeId: "c2" });
    await waitFor(() =>
      expect(slotOf(first.container, "c2").textContent).toContain(articleStrings.reviewing),
    );
    first.unmount();
    cleanup();
    clientMock.send.mockClear();
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
          lessonCard("c2", "s1", { lesson: key, n: 2, total: 2 }),
        ],
      }),
    );
    resetTeachStore();
    const second = renderPage("a");
    await screen.findByText("卡c2");
    expect(reviewCalls()).toHaveLength(0);
    expect(slotOf(second.container, "c2").textContent).not.toContain(articleStrings.reviewing);
  });

  it("关掉再开结果还在，不重审", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode(),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1 }),
        ],
      }),
    );
    withReview("a", "c1", reviewOf("ok"));
    const first = renderPage("a");
    await screen.findByText("卡c1");
    expect(slotOf(first.container, "c1").textContent).toContain(articleStrings.reviewOk);
    expect(reviewCalls()).toHaveLength(0);
    first.unmount();
    cleanup();
    const second = renderPage("a");
    await screen.findByText("卡c1");
    expect(slotOf(second.container, "c1").textContent).toContain(articleStrings.reviewOk);
    expect(reviewCalls()).toHaveLength(0);
  });

  it("fix 改卡后自动再审一次，撤销回到改之前，covers 和 terms 与其它字段还在", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({ s1: { status: "teaching", plan: [{ title: "A", from: 1, to: 2 }], cards: ["c1"] } }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1, title: "旧卡" }),
        ],
      }),
    );
    const doc = docs.get("a")!;
    const oldNode = doc.nodes.find((node) => node.id === "c1")!;
    const oldCard = oldNode.xuegen.card as Record<string, unknown>;
    const oldReview = reviewOf("doubt", {
      issues: [{ claim: "旧说法", book: "原书说法", fix: "新说法" }],
    });
    docs.set("a", {
      ...doc,
      nodes: doc.nodes.map((node) =>
        node.id === "c1"
          ? {
              ...node,
              color: "3",
              x: 555,
              y: 333,
              xuegen: {
                ...node.xuegen,
                card: { ...oldCard, covers: ["定义"], terms: ["术语"] },
                tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }],
                review: oldReview,
              },
            }
          : node,
      ),
    });
    const { container } = renderPage("a");
    await screen.findByText("旧卡");
    await userEvent.click(
      within(slotOf(container, "c1")).getByRole("button", { name: articleStrings.reviewDoubt(1) }),
    );
    const fixButton = within(slotOf(container, "c1")).getByRole("button", { name: articleStrings.fix });
    await userEvent.click(fixButton);
    const fixCall = reviewCalls()[0]!;
    expect(fixCall).toMatchObject({ canvasId: "a", nodeId: "c1", action: "fix" });
    await waitFor(() => expect(slotOf(container, "c1").textContent).toContain(articleStrings.fixing));
    const fixedCard = { ...oldCard, title: "新卡", paragraphs: ["新正文"], covers: ["定义"], terms: ["术语"] };
    const fixedReview = reviewOf("ok", { issues: [] });
    docs.set("a", {
      ...docs.get("a")!,
      nodes: docs.get("a")!.nodes.map((node) =>
        node.id === "c1"
          ? {
              ...node,
              text: "## 第 1 张 · 新卡\n\n新正文",
              xuegen: {
                ...node.xuegen,
                card: fixedCard,
                summary: "新小结",
                review: fixedReview,
              },
            }
          : node,
      ),
    });
    replyReview(fixCall.requestId, {
      ok: true,
      review: fixedReview,
      before: {
        card: { ...oldCard, covers: ["定义"], terms: ["术语"] },
        text: oldNode.text,
        summary: oldNode.xuegen.summary,
        review: oldReview,
      },
    });
    await screen.findByText("新卡");
    expect(slotOf(container, "c1").textContent).toContain(articleStrings.reviewOk);
    const undo = await screen.findByRole("button", { name: canvasStrings.undo });
    await userEvent.click(undo);
    await waitFor(() => expect(docs.get("a")!.nodes.find((node) => node.id === "c1")?.text).toBe(oldNode.text));
    const restored = docs.get("a")!.nodes.find((node) => node.id === "c1")!;
    expect(restored).toMatchObject({ x: 555, y: 333, color: "3" });
    expect(restored.xuegen.card).toMatchObject({ title: "旧卡", covers: ["定义"], terms: ["术语"] });
    expect(restored.xuegen.summary).toBe(oldNode.xuegen.summary);
    expect(restored.xuegen.tries).toHaveLength(1);
    expect(restored.xuegen.review).toMatchObject({ verdict: "doubt", issues: [{ claim: "旧说法" }] });
  });

  it("keep 记住不再提示，重开还是", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode(),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 1 }),
        ],
      }),
    );
    const doubt = reviewOf("doubt", {
      issues: [{ claim: "旧说法", book: "原书说法", fix: "新说法" }],
    });
    withReview("a", "c1", doubt);
    const first = renderPage("a");
    await screen.findByText("卡c1");
    await userEvent.click(
      within(slotOf(first.container, "c1")).getByRole("button", { name: articleStrings.reviewDoubt(1) }),
    );
    await userEvent.click(
      within(slotOf(first.container, "c1")).getByRole("button", { name: articleStrings.keep }),
    );
    expect(reviewCalls()[0]).toMatchObject({ action: "keep", nodeId: "c1" });
    const kept = { ...doubt, kept: true };
    withReview("a", "c1", kept);
    replyReview(reviewCalls()[0]!.requestId, { ok: true, review: kept });
    await waitFor(() =>
      expect(slotOf(first.container, "c1").textContent).toContain(articleStrings.reviewOk),
    );
    expect(slotOf(first.container, "c1").textContent).not.toContain(articleStrings.reviewDoubt(1));
    first.unmount();
    cleanup();
    const second = renderPage("a");
    await screen.findByText("卡c1");
    expect(slotOf(second.container, "c1").textContent).toContain(articleStrings.reviewOk);
    expect(reviewCalls()).toHaveLength(1);
  });
  it("离开时写好一张，回来补审一次、只一次", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
      }),
    );
    const first = renderPage("a", {}, { ahead: false, review: true });
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(first.container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    first.unmount();
    cleanup();
    const card = lessonCard("c2", "s1", { lesson: key, n: 2, total: 2, at: "2026-12-28T09:03:00.000Z" });
    addCard(
      "a",
      card,
      { s1: { status: "done", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    const second = renderPage("a", {}, { ahead: false, review: true });
    await screen.findByText("卡c2");
    await waitFor(() => expect(reviewCalls()).toHaveLength(1));
    expect(reviewCalls()[0]).toMatchObject({ canvasId: "a", nodeId: "c2", action: "check" });
    second.unmount();
    cleanup();
    const third = renderPage("a", {}, { ahead: false, review: true });
    await screen.findByText("卡c2");
    await waitFor(() => expect(slotOf(third.container, "c2")).toBeTruthy());
    expect(reviewCalls()).toHaveLength(1);
  });

  it("离开前已经审过的回来不重审", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
      }),
    );
    const first = renderPage("a", {}, { ahead: false, review: true });
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(first.container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    const card = lessonCard("c2", "s1", { lesson: key, n: 2, total: 2, at: "2026-12-28T09:03:00.000Z" });
    addCard(
      "a",
      card,
      { s1: { status: "done", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    await waitFor(() => expect(reviewCalls()).toHaveLength(1));
    const ok = reviewOf("ok");
    withReview("a", "c2", ok);
    replyReview(reviewCalls()[0]!.requestId, { ok: true, review: ok });
    await waitFor(() =>
      expect(slotOf(first.container, "c2").textContent).toContain(articleStrings.reviewOk),
    );
    first.unmount();
    cleanup();
    const second = renderPage("a", {}, { ahead: false, review: true });
    await screen.findByText("卡c2");
    expect(slotOf(second.container, "c2").textContent).toContain(articleStrings.reviewOk);
    expect(reviewCalls()).toHaveLength(1);
  });

  it("离开时写好、关着对照原书开关，回来不审", async () => {
    docs.set(
      "a",
      lessonDoc({
        nodes: [
          materialNode({
            s1: {
              status: "teaching",
              plan: [{ title: "A" }, { title: "B" }],
              cards: ["c1"],
            },
          }),
          lessonCard("c1", "s1", { lesson: key, n: 1, total: 2 }),
        ],
      }),
    );
    const first = renderPage("a", {}, { ahead: false, review: false });
    await screen.findByText("卡c1");
    await userEvent.click(within(slotOf(first.container, "c1")).getByRole("button", { name: "讲下一张" }));
    const next = teachCalls().filter((call) => call.action === "next").at(-1)!;
    first.unmount();
    cleanup();
    const card = lessonCard("c2", "s1", { lesson: key, n: 2, total: 2, at: "2026-12-28T09:03:00.000Z" });
    addCard(
      "a",
      card,
      { s1: { status: "done", plan: [{ title: "A" }, { title: "B" }], cards: ["c1", "c2"] } },
    );
    replyTeach(next.requestId, { ok: true, nodeId: "c2", done: true });
    const second = renderPage("a", {}, { ahead: false, review: false });
    await screen.findByText("卡c2");
    expect(slotOf(second.container, "c2").textContent).not.toContain(articleStrings.reviewing);
    expect(reviewCalls()).toHaveLength(0);
  });

});

describe("发请求前先写完留着的画布改动", () => {
  it("打开后马上点学这节：startLesson 发出前留着的高度已经写进文件", async () => {
    docs.set("a", courseDoc({ nodes: [materialNode()] }));
    lessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.1" }];
    lessonSections["math/D10"] = [];
    const seen: Array<number | undefined> = [];
    startLessonImpl = (request) => {
      seen.push(docs.get("a")?.nodes.find((item) => item.id === "m1")?.height);
      return startLessonDefault(request);
    };
    renderPage("a");
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(docs.get("a")?.nodes.find((item) => item.id === "m1")?.height).toBe(240);
    await clickStudy();
    await waitFor(() => expect(startCalls()).toHaveLength(1));
    expect(seen).toEqual([80]);
    expect(docs.get("a")?.nodes.find((item) => item.id === "m1")?.height).toBe(80);
  });
});
