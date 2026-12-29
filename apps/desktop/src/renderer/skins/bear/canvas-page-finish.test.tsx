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
  type CanvasListItem,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { SubjectOutline, SubjectOutlineCourse, SubjectOutlineLesson } from "@shared/subject-outline.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { getFinishState, resetFinishStore } from "../../core/canvas/finish-store.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { setTodayOverride } from "../../core/today.js";
import { VaultReloadProvider } from "../../core/board/reload-registry.js";
import { useVaultReloadTriggers } from "../../core/board/use-vault-reload.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

const TODAY = "2026-12-28";
const NOW = "2026-12-28T09:00:00.000Z";
const PATCH_NOW = "2026-12-28T09:05:00.000Z";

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
let writeMode: BackgroundMode;
let stopMode: BackgroundMode;
let backgroundRequests: Array<Record<string, unknown>>;
let heldReplies: Map<string, Record<string, unknown>>;
let finishSnapshot: { outline: SubjectOutline; todayData: CourseToday[] } | null;
let patchSeq: number;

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
    home: true,
    created: NOW,
    updated: NOW,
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
  docs = new Map();
  patchCalls = [];
  finishFailure = null;
  unfinishFailure = null;
  finishUndoable = true;
  recordStatusPending = false;
  recordStatusExists = true;
  writeMode = "auto";
  stopMode = "auto";
  backgroundRequests = [];
  heldReplies = new Map();
  finishSnapshot = null;
  patchSeq = 0;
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
      const entry = existing ?? entryOf(course, lesson);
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
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: outline });
    if (kind === "course.today") return Promise.resolve({ ok: true, data: todayData });
    if (kind === "course.finish") {
      if (finishFailure !== null) {
        return Promise.resolve({ ok: false, code: "script-failed", error: finishFailure });
      }
      const slug = request.slug as string;
      const lesson = request.lesson as string;
      applyFinish(slug, lesson);
      setTimeout(() => emitVaultChanged(), 0);
      return Promise.resolve({
        ok: true,
        data: {
          slug,
          record: "2026-12-28-01",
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
    if (kind === "course.recordStatus") {
      return Promise.resolve({
        ok: true,
        data: {
          exists: recordStatusExists,
          pending: recordStatusPending,
          done: false,
          verified: false,
          left: null,
          summary: null,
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
    const state = action === "write" ? "written" : action === "stop" ? "idle" : "writing";
    queueMicrotask(() => replyBackground(requestId, { state }));
  });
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
  setTodayOverride(null);
  window.localStorage.clear();
});

function ReloadTriggers(): null {
  useVaultReloadTriggers(false);
  return null;
}

function renderPage(overrides: Partial<CanvasPageProps> & { id?: string } = {}): ReturnType<typeof render> {
  const { id = "a", ...rest } = overrides;
  const create = vi.fn(async () => null);
  const rename = vi.fn(async () => true);
  const onOpen = vi.fn();
  return render(
    <VaultReloadProvider>
      <ReloadTriggers />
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
