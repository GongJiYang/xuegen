import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasFreeSection,
  type CanvasLessonEntry,
  type CanvasLessonSection,
  type CanvasListItem,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { buildFoldNode } from "@shared/canvas-fold.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { CourseRecordStatus } from "@shared/course-end.js";
import type { SubjectOutline, SubjectOutlineCourse, SubjectOutlineLesson } from "@shared/subject-outline.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { getFinishState, resetFinishStore } from "../../core/canvas/finish-store.js";
import { setPhase, stateKey } from "../../core/canvas/finish-core.js";
import { resetFoldRecords } from "../../core/canvas/use-fold-record.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { exerciseStrings } from "../../core/exercise/strings.js";
import { foldDateText } from "../../core/canvas/fold-view.js";
import { StudySlotContext } from "./study-slot.js";
import { setTodayOverride } from "../../core/today.js";
import { VaultReloadProvider } from "../../core/board/reload-registry.js";
import { useVaultReloadTriggers } from "../../core/board/use-vault-reload.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

const TODAY = "2026-12-28";
const NOW = "2026-12-28T09:00:00.000Z";
const PATCH_NOW = "2026-12-28T09:05:00.000Z";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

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

function outlineLesson(
  id: string,
  date: string,
  over: Partial<SubjectOutlineLesson> = {},
): SubjectOutlineLesson {
  return { id, date, plannedDate: date, done: false, content: `Ch5 §5.4：${id} 主题`, ...over };
}

function outlineCourse(
  slug: string,
  title: string,
  lessons: SubjectOutlineLesson[],
): SubjectOutlineCourse {
  return { slug, title, book: null, lessons, overview: null, skips: [] };
}

function todayLesson(id: string, date: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `Ch5 §5.4：${id} 主题`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function todayCourse(slug: string, title: string, over: Partial<CourseToday> = {}): CourseToday {
  return {
    slug,
    title,
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: null,
    defaultLesson: null,
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...over,
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

type BackgroundMode = "auto" | "hold" | { ok: false; error: string };

let docs: Map<string, CanvasDoc>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let outline: SubjectOutline;
let todayData: CourseToday[];
let finishFailure: string | null;
let unfinishFailure: string | null;
let finishUndoable: boolean;
let recordStatusPending: boolean;
let recordStatusExists: boolean;
let recordStatusOverrides: Map<string, Partial<CourseRecordStatus> | "error">;
let recordStatusReads: Array<{ slug: string; record: string }>;
let feedbackRequests: Array<Record<string, unknown>>;
let feedbackFailure: string | null;
let feedbackDelay: Promise<void> | null;
let resolveFeedbackDelay: (() => void) | null;
let backgroundStatusState: "writing" | "idle";
let writeMode: BackgroundMode;
let stopMode: BackgroundMode;
let finishDelay: Promise<void> | null;
let resolveFinishDelay: (() => void) | null;
let backgroundRequests: Array<Record<string, unknown>>;
let heldReplies: Map<string, Record<string, unknown>>;
let finishSnapshot: { outline: SubjectOutline; todayData: CourseToday[] } | null;
let patchSeq: number;
let sectionLessonsImpl: ((request: Record<string, unknown>) => Promise<unknown>) | null;
let assignSectionsImpl:
  | ((course: string, lesson: string, free: CanvasFreeSection) => CanvasLessonSection[])
  | null;
let finishRequests: Array<Record<string, unknown>>;
let assignCalls: Array<{ course: string; lesson: string }>;
let unassignCalls: Array<Record<string, unknown>>;
let recordSeq: number;

function emitVaultChanged(scope?: "canvas"): void {
  const event = scope === undefined ? { type: "vault-changed" } : { type: "vault-changed", scope };
  for (const listener of [...clientMock.listeners]) listener(event);
}

function replyBackground(requestId: string, payload: Record<string, unknown>): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-finish-reply", requestId, ok: true, ...payload });
  }
}

function replyFailure(requestId: string, error: string): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-finish-reply", requestId, ok: false, error });
  }
}

function applyFinish(slug: string, lessonId: string): void {
  finishSnapshot = { outline: clone(outline), todayData: clone(todayData) };
  const nextOutline = clone(outline);
  const nextToday = clone(todayData);
  const courseOutline = nextOutline.courses.find((course) => course.slug === slug);
  if (courseOutline !== undefined) {
    for (const lesson of courseOutline.lessons) {
      if (lesson.id === lessonId) lesson.done = true;
    }
  }
  const courseToday = nextToday.find((course) => course.slug === slug);
  if (courseToday !== undefined) {
    courseToday.doneLessons = [...(courseToday.doneLessons ?? []), lessonId];
    const next = courseOutline?.lessons.find((lesson) => !lesson.done);
    const nextTodayLesson =
      next === undefined ? null : todayLesson(next.id, next.date, { content: next.content });
    courseToday.todayLesson = nextTodayLesson;
    courseToday.nextLesson = nextTodayLesson;
    courseToday.defaultLesson = nextTodayLesson;
  }
  outline = nextOutline;
  todayData = nextToday;
}

function cardNode(id: string, lessonKey: string, n: number): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 80,
    xuegen: {
      kind: "card",
      lesson: lessonKey,
      card: { n, total: 2, title: `卡 ${n}`, paragraphs: ["内容"] },
      source: { material: "@lesson", section: lessonKey, title: "课" },
      summary: "小结",
      at: NOW,
    },
  };
}

function entryOf(
  course: string,
  lesson: string,
  over: Partial<CanvasLessonEntry> = {},
): CanvasLessonEntry {
  return {
    course,
    lesson,
    topic: `${lesson} 主题`,
    sections: [],
    missing: [],
    at: NOW,
    ...over,
  };
}

function makeDoc(
  learning: string | undefined,
  lessons: Record<string, CanvasLessonEntry> | undefined,
  nodes: CanvasDocNode[] = [],
): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "subject-a", now: NOW });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      home: true,
      ...(learning === undefined ? {} : { learning }),
      ...(lessons === undefined ? {} : { lessons }),
    },
  };
}

function listItem(id: string): CanvasListItem {
  return {
    id,
    title: "画布",
    subject: "subject-a",
    type: "note",
    home: true,
    created: NOW,
    updated: NOW,
    worked: NOW,
    nodes: 0,
  };
}

function setupMath(): void {
  outline = {
    subject: { id: "subject-a", title: "离散数学" },
    courses: [
      outlineCourse("math", "离散数学", [
        outlineLesson("D8", "2026-12-21"),
        outlineLesson("D9", "2026-12-25"),
        outlineLesson("D10", TODAY),
      ]),
    ],
    concepts: [],
  };
  const current = todayLesson("D10", TODAY);
  todayData = [
    todayCourse("math", "离散数学", {
      todayLesson: current,
      nextLesson: current,
      defaultLesson: current,
    }),
  ];
}

beforeEach(() => {
  setTodayOverride(TODAY);
  resetTeachStore();
  resetFinishStore();
  resetFindStore();
  resetFoldRecords();
  docs = new Map();
  patchCalls = [];
  finishFailure = null;
  unfinishFailure = null;
  finishUndoable = true;
  recordStatusPending = false;
  recordStatusExists = true;
  recordStatusOverrides = new Map();
  recordStatusReads = [];
  feedbackRequests = [];
  feedbackFailure = null;
  feedbackDelay = null;
  resolveFeedbackDelay = null;
  backgroundStatusState = "writing";
  writeMode = "auto";
  stopMode = "auto";
  finishDelay = null;
  resolveFinishDelay = null;
  backgroundRequests = [];
  heldReplies = new Map();
  finishSnapshot = null;
  patchSeq = 0;
  sectionLessonsImpl = null;
  assignSectionsImpl = null;
  finishRequests = [];
  assignCalls = [];
  unassignCalls = [];
  recordSeq = 0;
  setupMath();
  window.localStorage.clear();
  clientMock.pathForFile.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") {
      return Promise.resolve({
        ok: true,
        data: [...docs.keys()].map((id) => listItem(id)),
      });
    }
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const patch = request.patch as CanvasPatch;
      patchCalls.push({ id, patch });
      patchSeq += 1;
      const patchNow = new Date(Date.parse(PATCH_NOW) + patchSeq * 1000).toISOString();
      const result = applyCanvasPatch(current, patch, patchNow);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      setTimeout(() => emitVaultChanged("canvas"), 0);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "canvas.startLesson") {
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const course = request.course as string;
      const lesson = request.lesson as string;
      const key = `${course}/${lesson}`;
      const existing = current.xuegen.lessons?.[key];
      let entry = existing ?? entryOf(course, lesson);
      if (entry.finish?.partial === true) {
        const next = { ...entry };
        delete next.finish;
        entry = next;
      }
      docs.set(id, {
        ...current,
        xuegen: {
          ...current.xuegen,
          learning: key,
          lessons: { ...(current.xuegen.lessons ?? {}), [key]: entry },
        },
      });
      return Promise.resolve({
        ok: true,
        data: { course, lesson, topic: entry.topic, sections: entry.sections, missing: entry.missing },
      });
    }
    if (kind === "canvas.sectionLessons") {
      if (sectionLessonsImpl !== null) return sectionLessonsImpl(request);
      return Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [] } });
    }
    if (kind === "canvas.assignSection") {
      const id = request.id as string;
      const course = request.course as string;
      const lesson = request.lesson as string;
      const current = docs.get(id);
      const free = current?.xuegen.free;
      if (current === undefined || free === undefined) {
        return Promise.resolve({ ok: false, code: "invalid-request", error: "这一小节已经不在了" });
      }
      assignCalls.push({ course, lesson });
      const key = `${course}/${lesson}`;
      const previous = current.xuegen.lessons?.[key];
      const courseOutline = outline.courses.find((item) => item.slug === course);
      const lessonOutline = courseOutline?.lessons.find((item) => item.id === lesson);
      const sections =
        assignSectionsImpl !== null
          ? assignSectionsImpl(course, lesson, free)
          : previous?.sections.length
            ? previous.sections
            : [{ material: free.material, section: free.section, label: free.label }];
      const entry: CanvasLessonEntry = {
        ...(previous ?? entryOf(course, lesson)),
        course,
        lesson,
        ...(courseOutline === undefined ? {} : { courseTitle: courseOutline.title }),
        topic: lessonOutline?.content ?? previous?.topic ?? `${lesson} 主题`,
        sections,
        missing: [],
        at: previous?.at ?? NOW,
      };
      const setNodes = current.nodes
        .filter((node) => {
          const source = node.xuegen.source as { material?: string; section?: string } | undefined;
          return (
            node.xuegen.kind === "card" &&
            source?.material === free.material &&
            source?.section === free.section &&
            (node.xuegen.lesson === undefined || node.xuegen.lesson === "")
          );
        })
        .map((node) => ({ id: node.id, xuegen: { lesson: key } }));
      const patched = applyCanvasPatch(
        current,
        { lessons: { [key]: entry }, learning: key, free: null, ...(setNodes.length === 0 ? {} : { setNodes }) },
        PATCH_NOW,
      );
      if (!patched.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: patched.reason });
      docs.set(id, patched.doc);
      setTimeout(() => emitVaultChanged("canvas"), 0);
      return Promise.resolve({ ok: true, data: { key, from: free } });
    }
    if (kind === "canvas.unassignSection") {
      const id = request.id as string;
      const course = request.course as string;
      const lesson = request.lesson as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      unassignCalls.push(request);
      const key = `${course}/${lesson}`;
      const cards = new Set(request.cards as string[]);
      const setNodes = current.nodes
        .filter((node) => cards.has(node.id) && node.xuegen.lesson === key)
        .map((node) => ({ id: node.id, xuegen: { lesson: null } }));
      const patched = applyCanvasPatch(
        current,
        {
          free: request.from as CanvasFreeSection,
          learning: request.learning as string | null,
          lessons: { [key]: request.previous as CanvasLessonEntry | null },
          ...(setNodes.length === 0 ? {} : { setNodes }),
        },
        PATCH_NOW,
      );
      if (!patched.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: patched.reason });
      docs.set(id, patched.doc);
      setTimeout(() => emitVaultChanged("canvas"), 0);
      return Promise.resolve({ ok: true, data: { key } });
    }
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: outline });
    if (kind === "course.today") return Promise.resolve({ ok: true, data: todayData });
    if (kind === "course.finish") {
      if (finishDelay !== null) {
        const waiting = finishDelay;
        return waiting.then(() => {
          finishDelay = null;
          return clientMock.data(request);
        });
      }
      if (finishFailure !== null) {
        return Promise.resolve({ ok: false, code: "script-failed", error: finishFailure });
      }
      finishRequests.push(request);
      const slug = request.slug as string;
      const lesson = request.lesson as string;
      if (request.partial === true) {
        finishSnapshot = { outline: clone(outline), todayData: clone(todayData) };
      } else {
        applyFinish(slug, lesson);
      }
      setTimeout(() => emitVaultChanged(), 0);
      recordSeq += 1;
      return Promise.resolve({
        ok: true,
        data: {
          slug,
          record: `2026-12-28-${String(recordSeq).padStart(2, "0")}`,
          heading: "课",
          lesson: { id: lesson, content: "" },
          done: true,
          next: null,
          existing: false,
          undoable: finishUndoable,
        },
      });
    }
    if (kind === "course.unfinish") {
      if (unfinishFailure !== null) {
        return Promise.resolve({ ok: false, code: "script-failed", error: unfinishFailure });
      }
      if (finishSnapshot !== null) {
        outline = finishSnapshot.outline;
        todayData = finishSnapshot.todayData;
      }
      setTimeout(() => emitVaultChanged(), 0);
      return Promise.resolve({ ok: true, data: { restored: [], removed: [], keptCards: [] } });
    }
    if (kind === "course.feedback") {
      feedbackRequests.push(request);
      if (feedbackDelay !== null) {
        const waiting = feedbackDelay;
        return waiting.then(() => {
          feedbackDelay = null;
          return clientMock.data(request);
        });
      }
      if (feedbackFailure !== null) {
        return Promise.resolve({ ok: false, code: "script-failed", error: feedbackFailure });
      }
      const record = request.record as string;
      const previous = recordStatusOverrides.get(record);
      const base = previous !== undefined && previous !== "error" ? previous : {};
      recordStatusOverrides.set(record, {
        ...base,
        feedback: { amount: request.amount as string, level: request.level as string },
      });
      setTimeout(() => emitVaultChanged(), 0);
      return Promise.resolve({
        ok: true,
        data: {
          slug: request.slug,
          record,
          amount: request.amount,
          level: request.level,
          changed: true,
          undoable: true,
        },
      });
    }
    if (kind === "course.recordStatus") {
      const record = request.record as string;
      recordStatusReads.push({ slug: request.slug as string, record });
      const override = recordStatusOverrides.get(record);
      if (override === "error") {
        return Promise.resolve({ ok: false, code: "script-failed", error: "读不到" });
      }
      return Promise.resolve({
        ok: true,
        data: {
          exists: recordStatusExists,
          pending: recordStatusPending,
          done: false,
          verified: false,
          left: null,
          summary: null,
          text: null,
          feedback: null,
          ...(override ?? {}),
        },
      });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  clientMock.send.mockImplementation((request: Record<string, unknown>) => {
    if (request.type !== "canvas-finish") return;
    const requestId = request.requestId as string;
    const action = request.action as string;
    backgroundRequests.push(request);
    const mode = action === "write" ? writeMode : action === "stop" ? stopMode : "auto";
    if (mode === "hold") {
      heldReplies.set(requestId, request);
      return;
    }
    if (typeof mode === "object") {
      queueMicrotask(() => replyFailure(requestId, mode.error));
      return;
    }
    const state = action === "write" ? "written" : action === "stop" ? "idle" : backgroundStatusState;
    queueMicrotask(() => replyBackground(requestId, { state }));
  });
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

afterEach(() => {
  cleanup();
  resetTeachStore();
  resetFinishStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setTodayOverride(null);
  window.localStorage.clear();
});

function ReloadTriggers(): null {
  useVaultReloadTriggers(false);
  return null;
}

function renderPage(overrides: Partial<CanvasPageProps> & { id?: string; studySlot?: HTMLElement } = {}): ReturnType<typeof render> {
  const { id = "a", studySlot = null as HTMLElement | null, ...rest } = overrides;
  const create = vi.fn(async () => null);
  const rename = vi.fn(async () => true);
  const onOpen = vi.fn();
  return render(
    <VaultReloadProvider>
      <ReloadTriggers />
      <StudySlotContext.Provider value={studySlot}>
        <CanvasPage
          canvasId={id}
          items={[...docs.keys()].map((key) => listItem(key))}
          create={create}
          rename={rename}
          onOpen={onOpen}
          onStudyCourse={rest.onStudyCourse ?? vi.fn()}
          agentReady={rest.agentReady ?? true}
          {...rest}
        />
      </StudySlotContext.Provider>
    </VaultReloadProvider>,
  );
}

function lineGroup(): HTMLElement {
  return screen.getByRole("group", { name: courseLineStrings.label });
}

function learningDoc(lesson = "D10", cards = 2): CanvasDoc {
  const key = `math/${lesson}`;
  const nodes = Array.from({ length: cards }, (_, index) => cardNode(`c${index + 1}`, key, index + 1));
  const entry = entryOf("math", lesson);
  return makeDoc(key, { [key]: entry }, nodes);
}

async function clickFinish(): Promise<void> {
  await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.finish }));
}

describe("顶上那一行：学完了各时刻", () => {
  it("在学且至少有一张卡：照旧，学完了是次要按钮；讲完了变主按钮", async () => {
    docs.set("a", learningDoc("D10", 2));
    const first = renderPage();
    let group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.learning);
    expect(group.textContent).toContain("D10");
    expect(group.textContent).toContain("第 2 张");
    const finish = within(group).getByRole("button", { name: courseLineStrings.finish });
    expect(finish.className).toContain("bear-btn-secondary");
    expect(within(group).queryByRole("button", { name: courseLineStrings.stop })).toBeNull();
    expect(within(group).getByRole("button", { name: courseLineStrings.switchLesson })).toBeTruthy();
    first.unmount();

    const finishedDoc = learningDoc("D10", 2);
    finishedDoc.xuegen.lessons!["math/D10"] = entryOf("math", "D10", {
      teach: { status: "done", plan: [], cards: ["c1", "c2"] },
    });
    docs.set("a", finishedDoc);
    renderPage();
    group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.finished);
    const primary = within(group).getByRole("button", { name: courseLineStrings.finish });
    expect(primary.className).toContain("bear-btn-primary");
  });

  it("在学一张卡都没有：照旧，没有学完了", async () => {
    docs.set("a", learningDoc("D10", 0));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.learning);
    expect(group.textContent).toContain("D10");
    expect(within(group).queryByRole("button", { name: courseLineStrings.finish })).toBeNull();
    expect(within(group).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();
  });

  it("刚点：打勾，写正在写学习记录并用 polite 报一次，按钮是撤销、换一节、学这节", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = "hold";
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain(
        "✓ D10 学完了 · 正在写学习记录 ｜ 下一节 D8 D8 主题 · 排在 12-21",
      );
    });
    const group = lineGroup();
    const live = group.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toContain(courseLineStrings.finishWriting);
    const buttons = within(group).getAllByRole("button").map((button) => button.textContent);
    expect(buttons).toEqual([
      courseLineStrings.undo,
      courseLineStrings.switchLesson,
      courseLineStrings.studyLesson,
    ]);
  });

  it("写好了：只写 ✓ D10 学完了 ｜ 下一节 D8，按钮是撤销、换一节、学这节", async () => {
    docs.set("a", learningDoc("D10", 2));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 下一节 D8");
    });
    const group = lineGroup();
    expect(group.textContent).not.toContain(courseLineStrings.finishWriting);
    expect(group.textContent).not.toContain(courseLineStrings.finishFailedPrefix);
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      courseLineStrings.undo,
      courseLineStrings.switchLesson,
      courseLineStrings.studyLesson,
    ]);
  });

  it("没写成：写学习记录没写成和原因，按钮是再试一次、撤销、换一节、学这节", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = { ok: false, error: "连不上模型" };
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain(
        "✓ D10 学完了 · 学习记录没写成：连不上模型 ｜ 下一节 D8",
      );
    });
    const group = lineGroup();
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      courseLineStrings.retry,
      courseLineStrings.undo,
      courseLineStrings.switchLesson,
      courseLineStrings.studyLesson,
    ]);
  });

  it("全学完了：写 ✓ D10 学完了 ｜ 这门课学完了，按钮是撤销、换一节", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [outlineCourse("math", "离散数学", [outlineLesson("D10", TODAY)])],
      concepts: [],
    };
    const current = todayLesson("D10", TODAY);
    todayData = [
      todayCourse("math", "离散数学", {
        todayLesson: current,
        nextLesson: current,
        defaultLesson: current,
      }),
    ];
    docs.set("a", learningDoc("D10", 2));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 这门课学完了");
    });
    const group = lineGroup();
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual([
      courseLineStrings.undo,
      courseLineStrings.switchLesson,
    ]);
    expect(within(group).queryByRole("button", { name: courseLineStrings.studyLesson })).toBeNull();
  });

  it("刚点完课程进度还没重读：右边是同一节时先不显示右边和分隔线，也没有学这节", async () => {
    const doc = learningDoc("D10", 2);
    const entry = doc.xuegen.lessons!["math/D10"]!;
    doc.xuegen.lessons!["math/D10"] = {
      ...entry,
      finish: { record: "2026-12-28-01", at: NOW, undoable: true },
    };
    docs.set("a", doc);
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain("✓ D10 学完了");
    expect(group.textContent).not.toContain(courseLineStrings.learning);
    expect(group.textContent).not.toContain(courseLineStrings.separator);
    expect(group.querySelector(".bear-course-line-sep")).toBeNull();
    expect(within(group).queryByRole("button", { name: courseLineStrings.studyLesson })).toBeNull();
  });

  it("写到一半点撤销：撤销进行中不冒再试一次", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = "hold";
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("正在写学习记录");
    });
    stopMode = "hold";
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    await waitFor(() => {
      const undoAgain = within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }) as HTMLButtonElement;
      expect(undoAgain.disabled).toBe(true);
    });
    expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.retry })).toBeNull();
    const stop = backgroundRequests.find((request) => request.action === "stop");
    expect(stop).toBeDefined();
    const requestId = stop?.requestId as string;
    heldReplies.delete(requestId);
    act(() => replyBackground(requestId, { state: "idle" }));
    await waitFor(
      () => {
        expect(lineGroup().textContent).toContain("在学 D10");
      },
      { timeout: 2500 },
    );
  });
});

describe("顶上那一行：点按钮和换节", () => {
  it("点学完了只调一次；再试一次只调一次并写成；undoable false 没有撤销", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = { ok: false, error: "写不动" };
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    const finishButton = within(lineGroup()).getByRole("button", { name: courseLineStrings.finish });
    fireEvent.click(finishButton);
    fireEvent.click(finishButton);
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("学习记录没写成：写不动");
    });
    const finishCalls = clientMock.data.mock.calls.filter(
      (call: unknown[]) => (call[0] as { kind: string }).kind === "course.finish",
    );
    expect(finishCalls).toHaveLength(1);

    writeMode = "auto";
    const retry = within(lineGroup()).getByRole("button", { name: courseLineStrings.retry });
    fireEvent.click(retry);
    fireEvent.click(retry);
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 下一节 D8");
    });
    expect(getFinishState("a", "math/D10").phase).toBe("written");
    expect(
      backgroundRequests.filter((request) => request.action === "write"),
    ).toHaveLength(2);
    cleanup();

    resetFinishStore();
    setupMath();
    docs = new Map();
    docs.set("a", learningDoc("D10", 2));
    finishUndoable = false;
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(
      () => {
        expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 下一节 D8");
        expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.undo })).toBeNull();
      },
      { timeout: 2500 },
    );
  });

  it("撤销时两个按钮不能点", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = { ok: false, error: "写不动" };
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("学习记录没写成：写不动");
    });
    stopMode = "hold";
    const undo = within(lineGroup()).getByRole("button", { name: courseLineStrings.undo });
    fireEvent.click(undo);
    await waitFor(() => {
      const retry = within(lineGroup()).getByRole("button", { name: courseLineStrings.retry }) as HTMLButtonElement;
      const undoAgain = within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }) as HTMLButtonElement;
      expect(retry.disabled).toBe(true);
      expect(undoAgain.disabled).toBe(true);
    });
    const stopCount = backgroundRequests.filter((request) => request.action === "stop").length;
    fireEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    fireEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.retry }));
    expect(backgroundRequests.filter((request) => request.action === "stop")).toHaveLength(stopCount);
    const held = [...heldReplies.entries()][0];
    if (held !== undefined) {
      heldReplies.delete(held[0]);
      act(() => replyBackground(held[0], { state: "idle" }));
    }
    await waitFor(
      () => {
        expect(lineGroup().textContent).toContain("在学");
      },
      { timeout: 2500 },
    );
  });

  it("撤销成功变回在学 D10 · 第 2 张", async () => {
    docs.set("a", learningDoc("D10", 2));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 下一节 D8");
    });
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    await waitFor(
      () => {
        expect(lineGroup().textContent).toContain("在学 D10 D10 主题 · 第 2 张");
      },
      { timeout: 2500 },
    );
    expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.undo })).toBeNull();
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "course.unfinish")).toBe(true);
  });

  it("开始学 D8：只写在学 D8，没有撤销；前一节后台照样写完", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("math", "离散数学", [
          outlineLesson("D8", "2026-12-21"),
          outlineLesson("D10", TODAY),
        ]),
      ],
      concepts: [],
    };
    const current = todayLesson("D10", TODAY);
    todayData = [
      todayCourse("math", "离散数学", {
        todayLesson: current,
        nextLesson: current,
        defaultLesson: current,
      }),
    ];
    const d8 = makeDoc("math/D10", {
      "math/D10": entryOf("math", "D10"),
      "math/D8": entryOf("math", "D8", {
        teach: { status: "done", plan: [], cards: ["d8c1"] },
      }),
    }, [
      cardNode("c1", "math/D10", 1),
      cardNode("c2", "math/D10", 2),
      cardNode("d8c1", "math/D8", 1),
    ]);
    docs.set("a", d8);
    writeMode = "hold";
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("正在写学习记录");
    });
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("在学");
      expect(lineGroup().textContent).toContain("D8");
      expect(lineGroup().textContent).not.toContain("✓ D10");
      expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.undo })).toBeNull();
    });
    const held = [...heldReplies.entries()][0];
    expect(held).toBeDefined();
    if (held !== undefined) {
      heldReplies.delete(held[0]);
      act(() => replyBackground(held[0], { state: "written" }));
      await waitFor(() => expect(getFinishState("a", "math/D10").phase).toBe("written"));
    }
    expect(lineGroup().textContent).toContain("在学");
    expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.undo })).toBeNull();
  });

  it("一科两门课、没有书的课、换一种课次编号都对", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("first", "第一门", [
          outlineLesson("F1", TODAY),
          outlineLesson("F2", "2026-12-30"),
        ]),
        outlineCourse("second", "第二门", [outlineLesson("S1", TODAY)]),
      ],
      concepts: [],
    };
    const f1 = todayLesson("F1", TODAY);
    const s1 = todayLesson("S1", TODAY);
    todayData = [
      todayCourse("first", "第一门", { todayLesson: f1, nextLesson: f1, defaultLesson: f1 }),
      todayCourse("second", "第二门", { todayLesson: s1, nextLesson: s1, defaultLesson: s1 }),
    ];
    docs.set("a", makeDoc("first/F1", { "first/F1": entryOf("first", "F1") }, [
      cardNode("f1c1", "first/F1", 1),
    ]));
    const two = renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ F1 学完了 ｜ 下一节 F2 F2 主题 · 排在 12-30");
    });
    two.unmount();

    cleanup();
    resetFinishStore();
    docs = new Map();
    outline = {
      subject: { id: "subject-b", title: "数据结构" },
      courses: [
        outlineCourse("ds", "数据结构", [
          outlineLesson("第2讲", TODAY, { content: "第2讲 环形队列" }),
          outlineLesson("第3讲", "2026-12-30", { content: "第3讲 栈" }),
        ]),
      ],
      concepts: [],
    };
    const second = todayLesson("第2讲", TODAY, { content: "第2讲 环形队列" });
    todayData = [
      todayCourse("ds", "数据结构", {
        todayLesson: second,
        nextLesson: second,
        defaultLesson: second,
      }),
    ];
    const doc = makeDoc("ds/第2讲", { "ds/第2讲": entryOf("ds", "第2讲") }, [
      cardNode("x1", "ds/第2讲", 1),
    ]);
    doc.xuegen.subject = "subject-b";
    docs.set("b", doc);
    renderPage({ id: "b" });
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ 第2讲 学完了 ｜ 下一节 第3讲 第3讲 栈 · 排在 12-30");
    });
  });

  it("后台进程中途没了：显示没写成学根中途关掉了，能再试", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = "hold";
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("正在写学习记录");
    });
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({ type: "agent-status", status: "crashed" });
      }
    });
    await waitFor(() => {
      expect(lineGroup().textContent).toContain(
        "✓ D10 学完了 · 学习记录没写成：学根中途关掉了 ｜ 下一节 D8",
      );
    });
    writeMode = "auto";
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.retry }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了 ｜ 下一节 D8");
    });
    expect(getFinishState("a", "math/D10").phase).toBe("written");
    expect(backgroundRequests.filter((request) => request.action === "write")).toHaveLength(2);
  });

  it("撤销被拒时提示用 unfinish 的原因，不用 stop 的", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = { ok: false, error: "写不动" };
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("学习记录没写成：写不动");
    });
    stopMode = { ok: false, error: "停不下" };
    unfinishFailure = "记录写了一半，先停下";
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    await waitFor(() => {
      expect(screen.getByText("记录写了一半，先停下")).toBeTruthy();
    });
    expect(screen.queryByText("停不下")).toBeNull();
  });

  it("关掉课程进度插件整行没有，后台照样写完", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = "hold";
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("正在写学习记录");
    });
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    const held = [...heldReplies.entries()][0];
    expect(held).toBeDefined();
    if (held !== undefined) {
      heldReplies.delete(held[0]);
      act(() => replyBackground(held[0], { state: "written" }));
    }
    await waitFor(() => expect(getFinishState("a", "math/D10").phase).toBe("written"));
  });

  it("关掉课程进度插件整行没有；关掉讲课插件学完了还在", async () => {
    docs.set("a", learningDoc("D10", 2));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(screen.getByRole("switch", { name: "讲课" }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "讲课" }).getAttribute("aria-checked")).toBe("false"));
    const group = lineGroup();
    const finish = within(group).getByRole("button", { name: courseLineStrings.finish }) as HTMLButtonElement;
    expect(finish.disabled).toBe(false);
    fireEvent.keyDown(document, { key: "Escape" });
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.finish }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D10 学完了");
    });
  });
});

describe("直接点小节讲：学完了时算进哪一节", () => {
  const FREE: CanvasFreeSection = {
    material: "m1",
    section: "s2",
    label: "§5.5 算法正确性",
    at: TODAY + "T08:00:00.000Z",
  };

  function bookMaterial(teach: Record<string, unknown> = {}): CanvasDocNode {
    return {
      id: "m1",
      type: "text",
      x: 0,
      y: 0,
      width: 320,
      height: 80,
      text: "# Stars",
      xuegen: {
        kind: "material",
        format: "pdf",
        title: "Stars",
        file: "raw/books/stars.md",
        shelf: "stars",
        pages: 100,
        status: "ready",
        sections: [
          { id: "s2", level: 2, title: "5.5 算法正确性", from: 50, to: 59 },
          { id: "s3", level: 2, title: "5.6 终止性", from: 60, to: 69 },
        ],
        teach,
      },
    };
  }

  function freeCard(id: string, section = "s2", n = 1): CanvasDocNode {
    return {
      id,
      type: "text",
      x: 480,
      y: 0,
      width: 480,
      height: 80,
      text: `## 卡 ${n}`,
      xuegen: {
        kind: "card",
        card: { n, total: 1, title: `卡 ${n}`, covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "m1", section, title: section },
        at: NOW,
      },
    };
  }

  function freeDoc(over: {
    label?: string;
    cards?: number;
    teach?: Record<string, unknown>;
    lessons?: Record<string, CanvasLessonEntry>;
    learning?: string;
  } = {}): CanvasDoc {
    const nodes: CanvasDocNode[] = [bookMaterial(over.teach)];
    for (let index = 0; index < (over.cards ?? 1); index += 1) {
      nodes.push(freeCard(`c${index + 1}`, "s2", index + 1));
    }
    const doc = makeDoc(over.learning, over.lessons, nodes);
    doc.xuegen.free = { ...FREE, label: over.label ?? FREE.label };
    return doc;
  }

  function setupD12(lessons = ["D12"]): void {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse(
          "math",
          "离散数学",
          lessons.map((id) => outlineLesson(id, id === "D12" ? "2026-12-25" : TODAY)),
        ),
      ],
      concepts: [],
    };
    const current = todayLesson("D12", "2026-12-25");
    todayData = [
      todayCourse("math", "离散数学", {
        nextLesson: current,
        defaultLesson: current,
      }),
    ];
  }

  function option(lesson: string, course = "math", over: Partial<Record<string, string>> = {}) {
    return {
      course,
      courseTitle: over.courseTitle ?? "离散数学",
      lesson,
      topic: over.topic ?? `${lesson} 主题`,
      date: over.date ?? "2026-12-25",
    };
  }

  it("free 有一张卡：写不在课次里和按钮，清掉、关插件都不显示", async () => {
    docs.set("a", freeDoc());
    renderPage();
    let group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("在学 §5.5 算法正确性 · 不在课次里"));
    expect(within(group).queryByRole("button", { name: courseLineStrings.studyLesson })).toBeNull();
    expect(within(group).queryByRole("button", { name: courseLineStrings.stop })).toBeNull();
    expect(within(group).getByRole("button", { name: courseLineStrings.switchLesson })).toBeTruthy();
    const finishButton = within(group).getByRole("button", { name: courseLineStrings.finish });
    expect(finishButton.className).toContain("bear-btn-secondary");

    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    fireEvent.keyDown(document, { key: "Escape" });

    const doc = docs.get("a")!;
    const readsBefore = clientMock.data.mock.calls.filter(
      (call) => (call[0] as { kind: string }).kind === "canvas.read",
    ).length;
    delete doc.xuegen.free;
    act(() => emitVaultChanged());
    await waitFor(
      () => {
        const reads = clientMock.data.mock.calls.filter(
          (call) => (call[0] as { kind: string }).kind === "canvas.read",
        ).length;
        expect(reads).toBeGreaterThan(readsBefore);
      },
      { timeout: 3000 },
    );
    await waitFor(
      () => {
        expect(lineGroup().textContent).toContain(courseLineStrings.next);
        expect(lineGroup().textContent).not.toContain("不在课次里");
      },
      { timeout: 3000 },
    );
  });

  it("菜单：等待、失败再试、没有可选课次也一直能点不算进课次", async () => {
    docs.set("a", freeDoc());
    let resolveFirst: ((value: unknown) => void) | null = null;
    sectionLessonsImpl = () =>
      new Promise((resolve) => {
        resolveFirst = resolve;
      });
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.finish }));
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    expect(within(menu).getByText("§5.5 算进哪一节")).toBeTruthy();
    expect(within(menu).getByText("在找是哪一节…")).toBeTruthy();
    const skipWhileLoading = within(menu).getByRole("button", { name: /不算进课次/ }) as HTMLButtonElement;
    expect(skipWhileLoading.disabled).toBe(false);
    act(() => resolveFirst?.({ ok: false, code: "script-failed", error: "读不到" }));
    await within(menu).findByText("读不到");
    expect(within(menu).getByRole("button", { name: "再试一次" })).toBeTruthy();
    expect((within(menu).getByRole("button", { name: /不算进课次/ }) as HTMLButtonElement).disabled).toBe(false);

    sectionLessonsImpl = () => Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [] } });
    await userEvent.click(within(menu).getByRole("button", { name: "再试一次" }));
    await waitFor(() => expect(within(menu).queryByText(courseLineStrings.findingLesson)).toBeNull());
    expect(within(menu).getAllByRole("button")).toHaveLength(1);
    expect(within(menu).getByRole("button", { name: /不算进课次/ })).toBeTruthy();
  });

  it("两门课按课程分组；方向键、Home、End、Esc 都能用；Esc 后画布没变", async () => {
    docs.set("a", freeDoc());
    sectionLessonsImpl = () =>
      Promise.resolve({
        ok: true,
        data: {
          learned: false,
          exact: null,
          options: [
            option("A1", "first", { courseTitle: "第一门", topic: "主题甲", date: "2026-12-21" }),
            option("B1", "second", { courseTitle: "第二门", topic: "主题乙", date: TODAY }),
          ],
        },
      });
    const before = JSON.stringify(docs.get("a"));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    const trigger = within(group).getByRole("button", { name: courseLineStrings.finish });
    await userEvent.click(trigger);
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    const firstGroup = await within(menu).findByRole("group", { name: "第一门" });
    expect(within(firstGroup).getByText("第一门")).toBeTruthy();
    expect(within(firstGroup).getByRole("button", { name: /A1/ })).toBeTruthy();
    const secondGroup = within(menu).getByRole("group", { name: "第二门" });
    expect(within(secondGroup).getByRole("button", { name: /B1/ })).toBeTruthy();
    expect(within(secondGroup).getByText(courseLineStrings.today)).toBeTruthy();
    const focused = document.activeElement as HTMLElement;
    expect(focused.tagName).toBe("BUTTON");
    fireEvent.keyDown(focused, { key: "End" });
    expect(document.activeElement?.textContent).toContain("不算进课次");
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement?.textContent).toContain("A1");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toContain("B1");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "§5.5 算进哪一节" })).toBeNull());
    expect(document.activeElement).toBe(trigger);
    await userEvent.click(trigger);
    await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "§5.5 算进哪一节" })).toBeNull());
    expect(JSON.stringify(docs.get("a"))).toBe(before);
    expect(patchCalls).toHaveLength(0);
    expect(assignCalls).toHaveLength(0);
    expect(finishRequests).toHaveLength(0);
  });

  it("选 D12 还有别的小节没讲：算学了一半，能撤销回不在课次里", async () => {
    setupD12();
    docs.set(
      "a",
      freeDoc({
        teach: { s2: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] } },
        cards: 1,
      }),
    );
    assignSectionsImpl = () => [
      { material: "m1", section: "s2", label: "§5.5" },
      { material: "m1", section: "s3", label: "§5.6" },
    ];
    sectionLessonsImpl = () =>
      Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [option("D12")] } });
    writeMode = "hold";
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.finish }));
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    await userEvent.click(await within(menu).findByRole("button", { name: /D12/ }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("◐ D12 学了一半 · 正在写学习记录 ｜ 下一节 D12");
    });
    expect(finishRequests[0]).toMatchObject({ partial: true, left: "§5.6" });
    expect(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo })).toBeTruthy();
    expect(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();

    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("在学 §5.5 算法正确性 · 不在课次里");
    });
    expect(unassignCalls[0]).toMatchObject({
      course: "math",
      lesson: "D12",
      learning: null,
      previous: null,
      cards: ["c1"],
    });
    expect(docs.get("a")?.xuegen.lessons?.["math/D12"]).toBeUndefined();
    const held = [...heldReplies.entries()][0];
    if (held !== undefined) {
      heldReplies.delete(held[0]);
      act(() => replyFailure(held[0], "已停下"));
    }
  });

  it("选的那节正好都讲完：写 ✓ D12 学完了，视野移到收起来的卡", async () => {
    setupD12();
    docs.set(
      "a",
      freeDoc({
        teach: { s2: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] } },
        cards: 1,
      }),
    );
    assignSectionsImpl = () => [{ material: "m1", section: "s2", label: "§5.5" }];
    sectionLessonsImpl = () =>
      Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [option("D12")] } });
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    const doneFinish = within(group).getByRole("button", { name: courseLineStrings.finish });
    expect(doneFinish.className).toContain("bear-btn-primary");
    await userEvent.click(doneFinish);
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    await userEvent.click(await within(menu).findByRole("button", { name: /D12/ }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("✓ D12 学完了");
    });
    expect(finishRequests[0]).not.toHaveProperty("partial");
    await waitFor(() => expect(container.querySelector('.bear-node[data-kind="fold"]')).not.toBeNull());
    await waitFor(() => {
      const view = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { y: number; scale: number };
      expect(view.y).not.toBe(0);
      expect(view.scale).toBe(1);
    });
  });

  it("不算进课次：那一行变回原来的，不写课程页", async () => {
    setupD12();
    docs.set("a", freeDoc());
    sectionLessonsImpl = () =>
      Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [option("D12")] } });
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.finish }));
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    await userEvent.click(within(menu).getByRole("button", { name: /不算进课次/ }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain(courseLineStrings.next);
      expect(lineGroup().textContent).not.toContain("不在课次里");
    });
    expect(docs.get("a")?.xuegen.free).toBeUndefined();
    expect(finishRequests).toHaveLength(0);
    expect(assignCalls).toHaveLength(0);
    expect(unassignCalls).toHaveLength(0);
    expect(patchCalls).toEqual([{ id: "a", patch: { free: null } }]);
  });

  it("没有小节号、换一种课次编号也认得", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("math", "离散数学", [outlineLesson("第 3 讲", "2026-12-25", { content: "第 3 讲 主题" })]),
      ],
      concepts: [],
    };
    const current = todayLesson("第 3 讲", "2026-12-25", { content: "第 3 讲 主题" });
    todayData = [
      todayCourse("math", "离散数学", {
        nextLesson: current,
        defaultLesson: current,
      }),
    ];
    docs.set(
      "a",
      freeDoc({
        label: "算法正确性",
        teach: { s2: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] } },
      }),
    );
    assignSectionsImpl = () => [{ material: "m1", section: "s2", label: "算法正确性" }];
    sectionLessonsImpl = () =>
      Promise.resolve({
        ok: true,
        data: { learned: false, exact: null, options: [option("第 3 讲", "math", { topic: "第 3 讲 主题" })] },
      });
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("在学 算法正确性 · 不在课次里"));
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.finish }));
    const menu = await screen.findByRole("dialog", { name: "算法正确性 算进哪一节" });
    expect(within(menu).getByText("算法正确性 算进哪一节")).toBeTruthy();
    await userEvent.click(await within(menu).findByRole("button", { name: /第 3 讲/ }));
    await waitFor(() => expect(assignCalls).toHaveLength(1));
    expect(assignCalls[0]).toEqual({ course: "math", lesson: "第 3 讲" });
  });

  it("学一半后点学这节接着学完，能再点学完了，课程页两条记录", async () => {
    setupD12();
    docs.set(
      "a",
      freeDoc({
        teach: { s2: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] } },
        cards: 1,
      }),
    );
    assignSectionsImpl = () => [
      { material: "m1", section: "s2", label: "§5.5" },
      { material: "m1", section: "s3", label: "§5.6" },
    ];
    sectionLessonsImpl = () =>
      Promise.resolve({ ok: true, data: { learned: false, exact: null, options: [option("D12")] } });
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("不在课次里"));
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.finish }));
    const menu = await screen.findByRole("dialog", { name: "§5.5 算进哪一节" });
    await userEvent.click(await within(menu).findByRole("button", { name: /D12/ }));
    await waitFor(() => expect(lineGroup().textContent).toContain("◐ D12 学了一半"));
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() => {
      expect(lineGroup().textContent).toContain("在学 D12");
      expect(lineGroup().textContent).not.toContain("学了一半");
    });
    expect(docs.get("a")?.xuegen.lessons?.["math/D12"]?.finish).toBeUndefined();

    const baseCard = freeCard("c3", "s3", 1);
    await act(async () => {
      await clientMock.data({
        kind: "canvas.patch",
        id: "a",
        patch: {
          addNodes: [{ ...baseCard, xuegen: { ...baseCard.xuegen, lesson: "math/D12" } }],
          setNodes: [
            {
              id: "m1",
              xuegen: {
                teach: {
                  s2: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] },
                  s3: { status: "done", plan: [{ title: "乙" }], cards: ["c3"] },
                },
              },
            },
          ],
        },
      });
    });
    const stop = within(lineGroup()).queryByRole("button", { name: courseLineStrings.stop });
    if (stop !== null) await userEvent.click(stop);
    await waitFor(() => expect(lineGroup().textContent).toContain(courseLineStrings.finished), {
      timeout: 2500,
    });
    const finishButton = within(lineGroup()).getByRole("button", { name: courseLineStrings.finish });
    expect(finishButton.className).toContain("bear-btn-primary");
    await userEvent.click(finishButton);
    await waitFor(() => expect(lineGroup().textContent).toContain("✓ D12 学完了"));
    expect(finishRequests).toHaveLength(2);
    expect(finishRequests[0]).toMatchObject({ partial: true, left: "§5.6" });
    expect(finishRequests[1]).not.toHaveProperty("partial");
    expect(docs.get("a")?.xuegen.lessons?.["math/D12"]?.finish?.record).toBe("2026-12-28-02");
  });
});

describe("学完收成一张卡：fold", () => {
  const KEY = "math/D10";
  const FOLD_ID = "fold-1";
  const FINISH_AT = "2026-12-28T09:00:00.000Z";

  function foldCard(id: string, n: number, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
    return {
      ...cardNode(id, KEY, n),
      x: 200 + (n - 1) * 700,
      y: 300,
      width: 480,
      height: 80,
      xuegen: {
        ...cardNode(id, KEY, n).xuegen,
        card: {
          n,
          total: 2,
          title: `卡 ${n}`,
          paragraphs: ["内容"],
          terms: n === 1 ? ["强归纳"] : [],
          ...(n === 1 ? { check: "为什么强归纳？" } : {}),
        },
      },
      ...over,
    };
  }

  function foldDoc(open: boolean, count = 2): CanvasDoc {
    const cards = Array.from({ length: count }, (_, index) => foldCard(`c${index + 1}`, index + 1));
    const ask: CanvasDocNode = {
      id: "a1",
      type: "text",
      x: 200,
      y: 420,
      width: 340,
      height: 80,
      xuegen: {
        kind: "answer",
        answer: { question: "为什么？", title: "为什么？", paragraphs: ["答"] },
        summary: "答",
        source: { node: "c1" },
        at: FINISH_AT,
      },
    };
    const noteNode: CanvasDocNode = {
      id: "n1",
      type: "text",
      x: 600,
      y: 0,
      width: 340,
      height: 80,
      text: "我的笔记",
      xuegen: { kind: "note" },
    };
    const fold = buildFoldNode({
      id: FOLD_ID,
      lesson: KEY,
      topic: "D10 主题",
      open,
      at: FINISH_AT,
      x: 200,
      y: 300 - 148 - 48,
    });
    const entry = entryOf("math", "D10", {
      topic: "D10 主题",
      finish: { record: "2026-12-28-01", at: FINISH_AT, undoable: true },
    });
    const doc = makeDoc(KEY, { [KEY]: entry }, [...cards, ask, noteNode, fold]);
    doc.edges = [{ id: "e1", fromNode: "c1", toNode: "a1", xuegen: { by: "flow" } }];
    return doc;
  }

  function storedView(): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  it("收起看不到讲解卡、看得到笔记；展开坐标不变；删掉这张讲解卡都回来", async () => {
    docs.set("a", foldDoc(false));
    const { container } = renderPage();
    await screen.findByDisplayValue("我的笔记");
    expect(container.querySelector('.bear-node[data-node="c1"]')).toBeNull();
    expect(container.querySelector('.bear-node[data-node="a1"]')).toBeNull();
    const foldNode = container.querySelector('.bear-node[data-kind="fold"]') as HTMLElement;
    expect(foldNode).not.toBeNull();
    expect(foldNode.getAttribute("data-tone")).toBe("1");
    expect(foldNode.textContent).toContain(`D10 学的 · ${foldDateText(FINISH_AT)} · 2 张卡，问过 1 次`);
    expect(foldNode.textContent).toContain("D10 主题");
    const expand = within(foldNode).getByRole("button", { name: "展开 2 张" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expand);
    await waitFor(() => expect(container.querySelector('.bear-node[data-node="c1"]')).not.toBeNull());
    expect(container.querySelector('.bear-node[data-node="a1"]')).not.toBeNull();
    const slot = container.querySelector('[data-node-slot="c1"]') as HTMLElement;
    expect(slot.style.left).toBe("200px");
    expect(slot.style.top).toBe("300px");
    expect(within(container.querySelector('.bear-node[data-kind="fold"]') as HTMLElement).getByRole("button", { name: "收起" }).getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(container.querySelector('[data-node-slot="fold-1"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-node-slot="fold-1"]')?.hasAttribute("data-selected")).toBe(true),
    );
    fireEvent.keyDown(container.querySelector(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(container.querySelector('.bear-node[data-node="fold-1"]')).toBeNull());
    expect(container.querySelector('.bear-node[data-node="c1"]')).not.toBeNull();
    expect(container.querySelector('.bear-node[data-node="c2"]')).not.toBeNull();
    expect(screen.getByText(canvasStrings.foldRemoved)).toBeTruthy();
  });

  it("收起时学习栏、顶上那一行、后台材料的内容都不变", async () => {
    window.localStorage.setItem("xuegen.canvas.study.hidden", "0");
    const collapsed = foldDoc(false);
    docs.set("a", collapsed);
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    const { container } = renderPage({ studySlot: slot });
    await screen.findByDisplayValue("我的笔记");
    await userEvent.click(screen.getByRole("tab", { name: "术语" }));
    await waitFor(() => expect(slot.textContent).toContain("强归纳"));
    const lineBefore = lineGroup().textContent;
    const studyBefore = slot.textContent;
    const cardsBefore = JSON.stringify(collapsed.nodes.filter((node) => node.xuegen.kind === "card"));

    fireEvent.click(within(container.querySelector('.bear-node[data-kind="fold"]') as HTMLElement).getByRole("button", { name: "展开 2 张" }));
    await waitFor(() => expect(container.querySelector('.bear-node[data-node="c1"]')).not.toBeNull());
    expect(lineGroup().textContent).toBe(lineBefore);
    expect(slot.textContent).toBe(studyBefore);
    const expandedDoc = docs.get("a")!;
    expect(JSON.stringify(expandedDoc.nodes.filter((node) => node.xuegen.kind === "card"))).toBe(cardsBefore);
    slot.remove();
  });

  it("学习栏点检查理解：先展开再移过去", async () => {
    window.localStorage.setItem("xuegen.canvas.study.hidden", "0");
    docs.set("a", foldDoc(false, 1));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    const { container } = renderPage({ studySlot: slot });
    await screen.findByDisplayValue("我的笔记");
    await userEvent.click(screen.getByRole("tab", { name: exerciseStrings.studyQuestions(0, 1) }));
    const check = slot.querySelector<HTMLButtonElement>(".bear-cstudy-check");
    expect(check).not.toBeNull();
    fireEvent.click(check!);
    await waitFor(() => expect(container.querySelector('.bear-node[data-node="c1"]')).not.toBeNull());
    expect(patchCalls.at(-1)?.patch).toEqual({ setNodes: [{ id: FOLD_ID, xuegen: { open: true } }] });
    const view = storedView();
    expect(view.x !== 0 || view.y !== 0).toBe(true);
    expect(container.querySelector('[data-node-slot="c1"]')?.hasAttribute("data-selected")).toBe(true);
    slot.remove();
  });

  it("查找结果去看：先展开再移过去", async () => {
    docs.set("a", foldDoc(false, 1));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const findRequests: Array<Record<string, unknown>> = [];
    clientMock.send.mockImplementation((request: Record<string, unknown>) => {
      if (request.type === "canvas-find") findRequests.push(request);
    });
    const { container } = renderPage();
    await screen.findByDisplayValue("我的笔记");
    fireEvent.click(container.querySelector('[data-node-slot="n1"]')!);
    await waitFor(() => expect(container.querySelector(".bear-canvas-node-tool")).not.toBeNull());
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    fireEvent.click(within(tool).getByRole("button", { name: findStrings.action }));
    await waitFor(() => expect(findRequests).toHaveLength(1));
    act(() => {
      for (const listener of [...clientMock.listeners]) {
        listener({
          type: "canvas-find-reply",
          requestId: findRequests[0]!.requestId as string,
          ok: true,
          direction: "article",
          note: "",
          items: [{ id: "own-c1", kind: "own", title: "卡 1", why: "在画布上", url: "", canAdd: false, nodeId: "c1" }],
        });
      }
    });
    const goSee = await screen.findByRole("button", { name: findStrings.goSee });
    fireEvent.click(goSee);
    await waitFor(() => expect(container.querySelector('.bear-node[data-node="c1"]')).not.toBeNull());
    expect(patchCalls.at(-1)?.patch).toEqual({ setNodes: [{ id: FOLD_ID, xuegen: { open: true } }] });
    const view = storedView();
    expect(view.x !== 0 || view.y !== 0).toBe(true);
    expect(container.querySelector('[data-node-slot="c1"]')?.hasAttribute("data-selected")).toBe(true);
  });

  it("60 张卡收起、展开各一次，没有多余的写文件（只改 open）", async () => {
    const settled = foldDoc(true, 60);
    docs.set("a", { ...settled, nodes: settled.nodes.map((node) => ({ ...node, height: 80 })) });
    const { container } = renderPage();
    await screen.findByDisplayValue("我的笔记");
    await waitFor(() => expect(container.querySelectorAll('.bear-node[data-kind="card"]')).toHaveLength(60));
    patchCalls.length = 0;
    const foldEl = () => container.querySelector('.bear-node[data-kind="fold"]') as HTMLElement;
    fireEvent.click(within(foldEl()).getByRole("button", { name: "收起" }));
    await waitFor(() => expect(patchCalls).toHaveLength(1));
    expect(patchCalls[0]).toEqual({ id: "a", patch: { setNodes: [{ id: FOLD_ID, xuegen: { open: false } }] } });
    await waitFor(() => expect(container.querySelectorAll('.bear-node[data-kind="card"]')).toHaveLength(0));
    fireEvent.click(within(foldEl()).getByRole("button", { name: "展开 60 张" }));
    await waitFor(() => expect(patchCalls).toHaveLength(2));
    expect(patchCalls[1]).toEqual({ id: "a", patch: { setNodes: [{ id: FOLD_ID, xuegen: { open: true } }] } });
    await waitFor(() => expect(container.querySelectorAll('.bear-node[data-kind="card"]')).toHaveLength(60));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(patchCalls).toHaveLength(2);
  }, 15000);
});

describe("学完以后视野和回到提示", () => {
  const KEY = "math/D10";
  const FOLD_ID = "fold-1";
  const FINISH_AT = "2026-12-28T09:00:00.000Z";

  function placedCard(id: string, n: number, x: number, y: number): CanvasDocNode {
    return {
      ...cardNode(id, KEY, n),
      x,
      y,
    };
  }

  function storedView(): { x: number; y: number; scale: number } {
    return JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as {
      x: number;
      y: number;
      scale: number;
    };
  }

  function panCanvas(dx: number, dy: number): void {
    const canvas = document.querySelector<HTMLElement>(".bear-canvas")!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 77, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 77, clientX: 100 + dx, clientY: 100 + dy });
    fireEvent.pointerUp(canvas, { pointerId: 77, clientX: 100 + dx, clientY: 100 + dy });
  }

  it("学完后视野移到收起来的卡且不改缩放；用户拖过就不移；撤销后移到最后一张讲解卡", async () => {
    const doc = makeDoc(KEY, { [KEY]: entryOf("math", "D10") }, [
      placedCard("c1", 1, 0, 0),
      placedCard("c2", 2, 0, 120),
    ]);
    docs.set("a", doc);
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1.25 }));
    const { container } = renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    const foldNode = await waitFor(() => {
      const node = container.querySelector<HTMLElement>('.bear-node[data-kind="fold"]');
      expect(node).not.toBeNull();
      return node!;
    });
    await waitFor(() => {
      const view = storedView();
      expect(view.x).not.toBe(0);
      expect(view.scale).toBe(1.25);
      expect(container.querySelector('[data-node-slot="fold-1"]')?.hasAttribute("data-selected") || foldNode.hasAttribute("data-selected")).toBe(true);
    });
    expect(foldNode.textContent).toContain("D10 学的");
    const viewOnFold = storedView();

    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.undo }));
    await waitFor(() => {
      expect(container.querySelector('.bear-node[data-kind="fold"]')).toBeNull();
      expect(container.querySelector('[data-node-slot="c2"] .bear-node[data-selected]')).not.toBeNull();
    });
    await waitFor(() => expect(storedView().y).not.toBe(viewOnFold.y));
    expect(storedView().scale).toBe(1.25);
  });

  it("等学完的同时用户自己拖过画布，fold 出来后视野不动", async () => {
    const doc = makeDoc(KEY, { [KEY]: entryOf("math", "D10") }, [placedCard("c1", 1, 0, 0)]);
    docs.set("a", doc);
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    finishDelay = new Promise<void>((resolve) => {
      resolveFinishDelay = resolve;
    });
    await clickFinish();
    await waitFor(() => expect(resolveFinishDelay).not.toBeNull());
    panCanvas(60, 40);
    await waitFor(() => expect(storedView()).toEqual({ x: 60, y: 40, scale: 1 }));
    act(() => {
      resolveFinishDelay?.();
      resolveFinishDelay = null;
    });
    await waitFor(() => expect(document.querySelector('.bear-node[data-kind="fold"]')).not.toBeNull());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(storedView()).toEqual({ x: 60, y: 40, scale: 1 });
  });

  it("收起来的卡不显示回到提示，这一节学完后清掉", async () => {
    const cards = [placedCard("c1", 1, 0, 0), placedCard("c2", 2, 900, 300)];
    const fold = buildFoldNode({
      id: FOLD_ID,
      lesson: KEY,
      topic: "D10 主题",
      open: false,
      at: FINISH_AT,
      x: 0,
      y: -200,
    });
    const entry = entryOf("math", "D10", {
      finish: { record: "2026-12-28-01", at: FINISH_AT, undoable: true },
    });
    docs.set("a", makeDoc(KEY, { [KEY]: entry }, [...cards, fold]));
    window.localStorage.setItem("xuegen.canvas.learning.a", "c2");
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    await screen.findByText("D10 主题");
    expect(screen.queryByRole("button", { name: /回到 / })).toBeNull();
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.learning.a")).toBeNull());
    fireEvent.click(within(container.querySelector('.bear-node[data-kind="fold"]') as HTMLElement).getByRole("button", { name: "展开 2 张" }));
    await waitFor(() => expect(container.querySelector('[data-node-slot="c2"]')).not.toBeNull());
    expect(screen.queryByRole("button", { name: /回到 / })).toBeNull();
  });
});

describe("收起来的卡：学到哪、还差什么、下次从哪开始", () => {
  const FINISH_AT = "2026-12-28T09:00:00.000Z";
  const SUMMARY = {
    lesson: "D10",
    state: "done" as const,
    reached: "三张都讲完了",
    left: "三道「想一想」还没答",
    next: "先答这三道，再用强归纳证一个命题",
  };

  function foldOnly(
    lesson: string,
    record: string,
    id: string,
    x: number,
    y: number,
    withCard = false,
  ): CanvasDoc {
    const key = `math/${lesson}`;
    const entry = entryOf("math", lesson, {
      finish: { record, at: FINISH_AT, undoable: true },
    });
    const nodes: CanvasDocNode[] = [];
    if (withCard) nodes.push(cardNode(`${id}-c`, key, 1));
    nodes.push(
      buildFoldNode({
        id,
        lesson: key,
        topic: `${lesson} 主题`,
        open: false,
        at: FINISH_AT,
        x,
        y,
      }),
    );
    return makeDoc(undefined, { [key]: entry }, nodes);
  }

  async function foldEl(container: HTMLElement): Promise<HTMLElement> {
    return waitFor(() => {
      const fold = container.querySelector<HTMLElement>('.bear-node[data-kind="fold"]');
      expect(fold).not.toBeNull();
      return fold!;
    });
  }

  it("写好了：三行有公式和维基链接，能看学习记录、收起，全文里的截图显示，滚动不动画布", async () => {
    const record = "2026-12-28-01";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: { ...SUMMARY, reached: "看到 [[知识/页|字]] 和 $x^2$" },
      text: "# 学习记录\n\n![截图](wiki/assets/shot.png)\n\n完成了这一节。",
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120, true));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    expect(fold.textContent).toContain(canvasStrings.foldVerified);
    expect(fold.textContent).not.toContain(canvasStrings.foldUnverified);
    expect(fold.textContent).toContain("学到哪");
    expect(fold.textContent).toContain("还差什么");
    expect(fold.textContent).toContain("下次从哪开始");
    expect(fold.textContent).toContain("三道「想一想」还没答");
    expect(fold.textContent).toContain("先答这三道，再用强归纳证一个命题");
    expect(fold.textContent).toContain("字");
    expect(fold.textContent).not.toContain("[[");
    expect(fold.textContent).not.toContain("$");
    expect(fold.textContent).not.toContain("讲完了 ·");
    expect(fold.querySelector(".bear-fold-summary .katex")).not.toBeNull();
    expect(within(fold).getByRole("button", { name: "展开 1 张" })).toBeTruthy();
    const show = within(fold).getByRole("button", { name: canvasStrings.foldRecordShow });
    expect(show.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(show);
    const recordBox = await waitFor(() => {
      const box = fold.querySelector<HTMLElement>(".bear-fold-record");
      expect(box).not.toBeNull();
      return box!;
    });
    expect(within(fold).getByRole("button", { name: canvasStrings.foldRecordHide }).getAttribute("aria-expanded")).toBe("true");
    expect(recordBox.textContent).toContain("完成了这一节。");
    expect(recordBox.querySelector("img")?.getAttribute("src")).toContain("wiki/assets/shot.png");
    const before = window.localStorage.getItem("xuegen.canvas.view.a");
    fireEvent.wheel(recordBox, { deltaY: 120 });
    expect(window.localStorage.getItem("xuegen.canvas.view.a")).toBe(before);
    fireEvent.click(within(fold).getByRole("button", { name: canvasStrings.foldRecordHide }));
    await waitFor(() => expect(fold.querySelector(".bear-fold-record")).toBeNull());
    expect(within(fold).getByRole("button", { name: canvasStrings.foldRecordShow })).toBeTruthy();
  });

  it("没答题的写学完了还没验证", async () => {
    const record = "2026-12-28-02";
    recordStatusOverrides.set(record, {
      verified: false,
      summary: SUMMARY,
      text: "完成：D10",
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldUnverified));
    expect(fold.querySelector(".bear-fold-state")?.textContent).toBe("学完了，还没验证");
  });

  it("正在写：写学习记录写好后这里的说明，没有看学习记录", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = "hold";
    const { container } = renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => expect(container.querySelector('.bear-node[data-kind="fold"]')).not.toBeNull());
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldWriting));
    expect(within(fold).queryByRole("button", { name: canvasStrings.foldRecordShow })).toBeNull();
  });

  it("没写成：写原因和再试一次", async () => {
    docs.set("a", learningDoc("D10", 2));
    writeMode = { ok: false, error: "连不上模型" };
    const { container } = renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    await clickFinish();
    await waitFor(() => expect(container.querySelector('.bear-node[data-kind="fold"]')).not.toBeNull());
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain("学习记录没写成：连不上模型"));
    expect(within(fold).getByRole("button", { name: courseLineStrings.retry })).toBeTruthy();
  });

  it("读不到记录：写读不出来和再试一次，再试点能读出来", async () => {
    const record = "2026-12-28-03";
    recordStatusOverrides.set(record, "error");
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldRecordReadFailed));
    recordStatusOverrides.set(record, { verified: true, summary: SUMMARY, text: "正文" });
    fireEvent.click(within(fold).getByRole("button", { name: canvasStrings.foldRetry }));
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    expect(fold.textContent).toContain("三张都讲完了");
  });

  it("记录不在了：只写标题和展开", async () => {
    const record = "2026-12-28-04";
    recordStatusOverrides.set(record, { exists: false });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120, true));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(recordStatusReads.length).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(fold.textContent).toContain("D10 主题");
    expect(fold.textContent).not.toContain(canvasStrings.foldVerified);
    expect(fold.textContent).not.toContain(canvasStrings.foldWriting);
    expect(fold.textContent).not.toContain(canvasStrings.foldRecordReadFailed);
    expect(within(fold).queryByRole("button", { name: canvasStrings.foldRecordShow })).toBeNull();
    expect(within(fold).getByRole("button", { name: "展开 1 张" })).toBeTruthy();
  });

  it("不是正在学的那一节没写成，卡上再试变正在写，顶上那一行不受影响", async () => {
    const base = learningDoc("D10", 2);
    const d8key = "math/D8";
    const record = "2026-12-28-05";
    const d8entry = entryOf("math", "D8", {
      finish: { record, at: FINISH_AT, undoable: true },
    });
    const fold = buildFoldNode({
      id: "fold-d8",
      lesson: d8key,
      topic: "D8 主题",
      open: false,
      at: FINISH_AT,
      x: 900,
      y: 100,
    });
    const doc: CanvasDoc = {
      ...base,
      nodes: [...base.nodes, fold],
      xuegen: { ...base.xuegen, lessons: { ...base.xuegen.lessons, [d8key]: d8entry } },
    };
    docs.set("a", doc);
    recordStatusOverrides.set(record, { pending: false, verified: true, summary: SUMMARY, text: "正文" });
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    setPhase(stateKey("a", d8key), "failed", "连不上模型");
    writeMode = "hold";
    const { container } = renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    const before = lineGroup().textContent;
    expect(before).toContain("在学");
    expect(before).toContain("D10");
    const foldBox = await waitFor(() => {
      const node = container.querySelector<HTMLElement>('.bear-node[data-kind="fold"]');
      expect(node).not.toBeNull();
      return node!;
    });
    await waitFor(() => expect(foldBox.textContent).toContain("学习记录没写成：连不上模型"));
    fireEvent.click(within(foldBox).getByRole("button", { name: canvasStrings.foldRetry }));
    await waitFor(() => expect(foldBox.textContent).toContain(canvasStrings.foldWriting));
    expect(lineGroup().textContent).toBe(before);
    expect(getFinishState("a", d8key).phase).toBe("writing");
    expect(
      backgroundRequests.filter((request) => request.action === "write").map((request) => request.lesson),
    ).toEqual(["math/D8"]);
  });

  it("重开应用：待写的显示学根中途关掉了，能再试", async () => {
    const record = "2026-12-28-06";
    backgroundStatusState = "idle";
    recordStatusOverrides.set(record, { pending: true });
    docs.set("a", foldOnly("D8", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain("学习记录没写成：学根中途关掉了"));
    expect(getFinishState("a", "math/D8").phase).toBe("failed");
    expect(within(fold).getByRole("button", { name: canvasStrings.foldRetry })).toBeTruthy();
    recordStatusOverrides.set(record, {
      pending: false,
      verified: true,
      summary: SUMMARY,
      text: "正文",
    });
    writeMode = "auto";
    fireEvent.click(within(fold).getByRole("button", { name: canvasStrings.foldRetry }));
    await waitFor(() => expect(getFinishState("a", "math/D8").phase).toBe("written"));
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    expect(backgroundRequests.filter((request) => request.action === "write")).toHaveLength(1);
  });

  it("看学习记录：单独一行的 ![[…|600]] 去掉不显示，别的内容都在", async () => {
    const record = "2026-12-28-10";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "完成：D10\n\n记录正文。\n\n![[a/b.png|600]]\n\n最后一句。",
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    fireEvent.click(within(fold).getByRole("button", { name: canvasStrings.foldRecordShow }));
    const recordBox = await waitFor(() => {
      const box = fold.querySelector<HTMLElement>(".bear-fold-record");
      expect(box).not.toBeNull();
      return box!;
    });
    expect(recordBox.textContent).not.toContain("!600");
    expect(recordBox.textContent).toContain("记录正文。");
    expect(recordBox.textContent).toContain("最后一句。");
  });

  it("反馈：只选一个不发请求，选齐发一次，再改一个又发一次，没有记录时两项都没选中", async () => {
    const record = "2026-12-28-11";
    recordStatusOverrides.set(record, { verified: true, summary: SUMMARY, text: "正文", feedback: null });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    const amountGroup = await within(fold).findByRole("radiogroup", { name: endArticle.amount });
    const levelGroup = within(fold).getByRole("radiogroup", { name: endArticle.difficulty });
    expect(within(amountGroup).getAllByRole("radio")).toHaveLength(3);
    expect(within(levelGroup).getAllByRole("radio")).toHaveLength(3);
    for (const radio of [...within(amountGroup).getAllByRole("radio"), ...within(levelGroup).getAllByRole("radio")]) {
      expect(radio.getAttribute("aria-checked")).toBe("false");
    }
    fireEvent.click(within(amountGroup).getByRole("radio", { name: "刚好" }));
    expect(within(amountGroup).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true");
    expect(feedbackRequests).toHaveLength(0);
    fireEvent.click(within(levelGroup).getByRole("radio", { name: "吃力" }));
    await waitFor(() => expect(feedbackRequests).toHaveLength(1));
    expect(feedbackRequests[0]).toMatchObject({
      kind: "course.feedback",
      slug: "math",
      record,
      amount: "刚好",
      level: "吃力",
    });
    fireEvent.click(within(amountGroup).getByRole("radio", { name: "偏多" }));
    await waitFor(() => expect(feedbackRequests).toHaveLength(2));
    expect(feedbackRequests[1]).toMatchObject({ amount: "偏多", level: "吃力" });
  });

  it("反馈：重开画布后显示记录里的那一行", async () => {
    const record = "2026-12-28-12";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "正文",
      feedback: { amount: "刚好", level: "吃力" },
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const first = renderPage();
    const fold = await foldEl(first.container);
    await waitFor(() =>
      expect(within(fold).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(within(fold).getByRole("radio", { name: "吃力" }).getAttribute("aria-checked")).toBe("true");
    expect(within(fold).getByRole("radio", { name: "偏少" }).getAttribute("aria-checked")).toBe("false");
    first.unmount();
    resetFoldRecords();
    const second = renderPage();
    const foldAgain = await foldEl(second.container);
    await waitFor(() =>
      expect(within(foldAgain).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(within(foldAgain).getByRole("radio", { name: "吃力" }).getAttribute("aria-checked")).toBe("true");
  });

  it("反馈：写的时候不能再点；失败提示原因，选中的变回记录里的样子", async () => {
    const record = "2026-12-28-13";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "正文",
      feedback: { amount: "刚好", level: "正好" },
    });
    feedbackFailure = "反馈没写成：磁盘满了";
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() =>
      expect(within(fold).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
    feedbackDelay = new Promise<void>((resolve) => {
      resolveFeedbackDelay = resolve;
    });
    fireEvent.click(within(fold).getByRole("radio", { name: "偏多" }));
    await waitFor(() => expect(feedbackRequests).toHaveLength(1));
    for (const radio of within(fold).getAllByRole("radio") as HTMLButtonElement[]) {
      expect(radio.disabled).toBe(true);
    }
    act(() => {
      resolveFeedbackDelay?.();
      resolveFeedbackDelay = null;
    });
    await waitFor(() => expect(feedbackRequests).toHaveLength(2));
    await waitFor(() =>
      expect(within(fold).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(within(fold).getByRole("radio", { name: "偏多" }).getAttribute("aria-checked")).toBe("false");
    for (const radio of within(fold).getAllByRole("radio") as HTMLButtonElement[]) {
      expect(radio.disabled).toBe(false);
    }
    expect(await screen.findByText(/反馈没写成：磁盘满了/)).toBeTruthy();
  });

  it("反馈：左右键换选项，和一般单选一样；点它不带动画布", async () => {
    const record = "2026-12-28-16";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "正文",
      feedback: { amount: "刚好", level: "吃力" },
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    const amountGroup = await within(fold).findByRole("radiogroup", { name: endArticle.amount });
    await waitFor(() =>
      expect(within(amountGroup).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
    const viewBefore = window.localStorage.getItem("xuegen.canvas.view.a");
    const justRight = within(amountGroup).getByRole("radio", { name: "刚好" });
    fireEvent.pointerDown(justRight, { button: 0, pointerId: 55, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(container.querySelector(".bear-canvas")!, { pointerId: 55, clientX: 160, clientY: 140 });
    fireEvent.pointerUp(container.querySelector(".bear-canvas")!, { pointerId: 55, clientX: 160, clientY: 140 });
    expect(window.localStorage.getItem("xuegen.canvas.view.a")).toBe(viewBefore);
    justRight.focus();
    fireEvent.keyDown(justRight, { key: "ArrowRight" });
    await waitFor(() =>
      expect(within(amountGroup).getByRole("radio", { name: "偏多" }).getAttribute("aria-checked")).toBe("true"),
    );
    await waitFor(() => expect(feedbackRequests).toHaveLength(1));
    expect(feedbackRequests[0]).toMatchObject({ amount: "偏多", level: "吃力" });
    expect(document.activeElement).toBe(within(amountGroup).getByRole("radio", { name: "偏多" }));
    fireEvent.keyDown(within(amountGroup).getByRole("radio", { name: "偏多" }), { key: "ArrowLeft" });
    await waitFor(() =>
      expect(within(amountGroup).getByRole("radio", { name: "刚好" }).getAttribute("aria-checked")).toBe("true"),
    );
  });

  it("反馈：学习记录待写时没有这一行", async () => {
    const record = "2026-12-28-14";
    recordStatusOverrides.set(record, { pending: true });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    const fold = await foldEl(container);
    await waitFor(() => expect(recordStatusReads.length).toBeGreaterThan(0));
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldWriting));
    expect(within(fold).queryByRole("radiogroup", { name: endArticle.amount })).toBeNull();
  });

  it("反馈：查看模式和缩得很小时不显示", async () => {
    const record = "2026-12-28-15";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "正文",
      feedback: { amount: "刚好", level: "吃力" },
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    window.localStorage.setItem("xuegen.canvas.viewMode.page", "1");
    const view = renderPage();
    const viewFold = await foldEl(view.container);
    await waitFor(() => expect(viewFold.textContent).toContain(canvasStrings.foldVerified));
    expect(within(viewFold).queryByRole("radiogroup", { name: endArticle.amount })).toBeNull();
    view.unmount();
    resetFoldRecords();
    window.localStorage.removeItem("xuegen.canvas.viewMode.page");
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.3 }));
    const far = renderPage();
    const farFold = await foldEl(far.container);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(within(farFold).queryByRole("radiogroup", { name: endArticle.amount })).toBeNull();
  });

  it("制卡：写好了才有，带说明，点一次只发一次", async () => {
    const record = "2026-12-28-17";
    recordStatusOverrides.set(record, { verified: true, summary: SUMMARY, text: "正文" });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120, true));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const onMakeCards = vi.fn();
    const { container } = renderPage({ onMakeCards });
    const fold = await foldEl(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    const button = within(fold).getByRole("button", { name: canvasStrings.foldMakeCards });
    expect(button.getAttribute("title")).toBe(canvasStrings.foldMakeCardsHint);
    expect(button.classList.contains("bear-btn-secondary")).toBe(true);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onMakeCards).toHaveBeenCalledTimes(1);
    const [slug, text] = onMakeCards.mock.calls[0]!;
    expect(slug).toBe("math");
    expect(text).toContain("/skill:wiki-save 按「课程卡」起草 math D10（D10 主题）的卡");
    expect(text).toContain("这一节在画布上讲了：");
    expect(text).toContain(`学习记录：wiki/courses/math.md 的 ${record}`);
    expect(text).toContain("⟦xuegen:cards|math|math⟧");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    fireEvent.click(button);
    expect(onMakeCards).toHaveBeenCalledTimes(2);
  });

  it("制卡：学习记录还没写好或没有学习记录时不显示", async () => {
    const pending = "2026-12-28-18";
    recordStatusOverrides.set(pending, { pending: true });
    docs.set("a", foldOnly("D10", pending, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const onMakeCards = vi.fn();
    const first = renderPage({ onMakeCards });
    const fold = await foldEl(first.container);
    await waitFor(() => expect(recordStatusReads.length).toBeGreaterThan(0));
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldWriting));
    expect(within(fold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    first.unmount();
    resetFoldRecords();
    const missing = "2026-12-28-19";
    recordStatusOverrides.set(missing, { exists: false });
    docs.set("a", foldOnly("D10", missing, "fold-2", 100, 120));
    const second = renderPage({ onMakeCards });
    const missingFold = await foldEl(second.container);
    await waitFor(() => expect(recordStatusReads.length).toBeGreaterThan(1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(within(missingFold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
  });

  it("制卡：没有会话接口、单独画布、查看模式、缩得很小时不显示，agentReady 为假不能点", async () => {
    const record = "2026-12-28-20";
    recordStatusOverrides.set(record, {
      verified: true,
      summary: SUMMARY,
      text: "正文",
      feedback: { amount: "刚好", level: "吃力" },
    });
    docs.set("a", foldOnly("D10", record, "fold-1", 100, 120));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const noInterface = renderPage();
    const firstFold = await foldEl(noInterface.container);
    await waitFor(() => expect(firstFold.textContent).toContain(canvasStrings.foldVerified));
    expect(within(firstFold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    noInterface.unmount();
    resetFoldRecords();

    const standalone = foldOnly("D10", record, "fold-2", 100, 120);
    standalone.xuegen.subject = null;
    docs.set("a", standalone);
    const onMakeCards = vi.fn();
    const ownCanvas = renderPage({ onMakeCards });
    const ownFold = await foldEl(ownCanvas.container);
    await waitFor(() => expect(ownFold.textContent).toContain(canvasStrings.foldVerified));
    expect(within(ownFold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    ownCanvas.unmount();
    resetFoldRecords();

    docs.set("a", foldOnly("D10", record, "fold-3", 100, 120));
    window.localStorage.setItem("xuegen.canvas.viewMode.page", "1");
    const view = renderPage({ onMakeCards });
    const viewFold = await foldEl(view.container);
    await waitFor(() => expect(viewFold.textContent).toContain(canvasStrings.foldVerified));
    expect(within(viewFold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    view.unmount();
    resetFoldRecords();
    window.localStorage.removeItem("xuegen.canvas.viewMode.page");
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 0.3 }));
    const far = renderPage({ onMakeCards });
    const farFold = await foldEl(far.container);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(within(farFold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    far.unmount();
    resetFoldRecords();

    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const notReady = renderPage({ onMakeCards, agentReady: false });
    const notReadyFold = await foldEl(notReady.container);
    await waitFor(() => expect(notReadyFold.textContent).toContain(canvasStrings.foldVerified));
    const disabled = within(notReadyFold).getByRole("button", {
      name: canvasStrings.foldMakeCards,
    }) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    fireEvent.click(disabled);
    expect(onMakeCards).not.toHaveBeenCalled();
  });

  it("30 张收起来的卡、屏幕里 3 张：只读 3 条", async () => {
    const nodes: CanvasDocNode[] = [];
    const lessons: Record<string, CanvasLessonEntry> = {};
    for (let index = 1; index <= 30; index += 1) {
      const lesson = `L${index}`;
      const key = `math/${lesson}`;
      const record = `2026-12-28-${String(index).padStart(2, "0")}`;
      const onScreen = index <= 3;
      nodes.push(
        buildFoldNode({
          id: `fold-${index}`,
          lesson: key,
          topic: `${lesson} 主题`,
          open: false,
          at: FINISH_AT,
          x: onScreen ? 100 : 3000,
          y: onScreen ? (index - 1) * 200 : 0,
        }),
      );
      lessons[key] = entryOf("math", lesson, {
        finish: { record, at: FINISH_AT, undoable: true },
      });
    }
    docs.set("a", makeDoc(undefined, lessons, nodes));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelectorAll('.bear-node[data-kind="fold"]')).toHaveLength(30));
    await waitFor(() => expect(recordStatusReads).toHaveLength(3));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(recordStatusReads).toHaveLength(3);
    expect(new Set(recordStatusReads.map((entry) => entry.record))).toEqual(
      new Set(["2026-12-28-01", "2026-12-28-02", "2026-12-28-03"]),
    );
  });
});

describe("发请求前先写完留着的画布改动", () => {
  it("打开后马上点学完了：course.finish 发出前留着的高度已经写进文件", async () => {
    const doc = learningDoc("D10", 2);
    doc.nodes = doc.nodes.map((item) => ({ ...item, height: 200 }));
    docs.set("a", doc);
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(patchCalls).toHaveLength(0);
    const heightsAtFinish: Array<number | undefined> = [];
    const base = clientMock.data.getMockImplementation()!;
    clientMock.data.mockImplementation((request: Record<string, unknown>) => {
      if (request.kind === "course.finish") {
        heightsAtFinish.push(docs.get("a")?.nodes.find((item) => item.id === "c1")?.height);
      }
      return base(request);
    });
    await clickFinish();
    await waitFor(() => expect(heightsAtFinish).toHaveLength(1));
    expect(heightsAtFinish).toEqual([80]);
    expect(patchCalls[0]).toMatchObject({
      id: "a",
      patch: {
        quiet: true,
        setNodes: expect.arrayContaining([{ id: "c1", height: 80 }]),
      },
    });
  });
});
