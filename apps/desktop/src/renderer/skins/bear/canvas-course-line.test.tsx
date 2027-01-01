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
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { setTodayOverride } from "../../core/today.js";
import { VaultReloadProvider } from "../../core/board/reload-registry.js";
import { useVaultReloadTriggers } from "../../core/board/use-vault-reload.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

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

let docs: Map<string, CanvasDoc>;
let patchCalls: Array<{ id: string; patch: CanvasPatch }>;
let outline: SubjectOutline;
let todayData: CourseToday[];
let failRead: boolean;
let deferredOutline: { promise: Promise<{ ok: true; data: SubjectOutline }>; resolve: (value: { ok: true; data: SubjectOutline }) => void } | null;

function noteNode(id: string, text: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text,
    xuegen: { kind: "note", shape: "box" },
  };
}

function makeDoc(subject: string | null, home: boolean, nodes: CanvasDocNode[] = []): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject, now: NOW });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: { ...doc.xuegen, ...(home ? { home: true } : {}) },
  };
}

function listItem(id: string, subject: string | null, home: boolean): CanvasListItem {
  return {
    id,
    title: "画布",
    subject,
    type: "note",
    ...(home ? { home: true } : {}),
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
        outlineLesson("D7", "2026-12-21", { done: true }),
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
  docs = new Map();
  patchCalls = [];
  failRead = false;
  deferredOutline = null;
  setupMath();
  window.localStorage.clear();
  clientMock.pathForFile.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItem("a", "subject-a", true) });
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
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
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
      const entry: CanvasLessonEntry = existing ?? {
        course,
        lesson,
        topic: `${lesson} 主题`,
        sections: [],
        missing: [],
        at: NOW,
      };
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
    if (kind === "subject.outline") {
      if (failRead) return Promise.resolve({ ok: false, code: "script-failed", error: "课程页读不到" });
      if (deferredOutline !== null) return deferredOutline.promise;
      return Promise.resolve({ ok: true, data: outline });
    }
    if (kind === "course.today") {
      if (failRead) return Promise.resolve({ ok: false, code: "script-failed", error: "课程页读不到" });
      return Promise.resolve({ ok: true, data: todayData });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

afterEach(() => {
  cleanup();
  resetTeachStore();
  vi.restoreAllMocks();
  setTodayOverride(null);
  window.localStorage.clear();
});

function ReloadTriggers(): null {
  useVaultReloadTriggers(false);
  return null;
}

function renderPage(
  overrides: Partial<CanvasPageProps> & { id?: string } = {},
): ReturnType<typeof render> {
  const { id = "a", ...rest } = overrides;
  const create = vi.fn(async () => null);
  const rename = vi.fn(async () => true);
  const onOpen = vi.fn();
  return render(
    <VaultReloadProvider>
      <ReloadTriggers />
      <CanvasPage
        canvasId={id}
        items={[...docs.keys()].map((key) => listItem(key, docs.get(key)?.xuegen.subject ?? null, docs.get(key)?.xuegen.home === true))}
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

describe("CanvasCourseLine 出现和消失", () => {
  it("科目画布显示下一节，自己建的不显示；关插件立刻消失，再打开出现；查看打开时没有", async () => {
    docs.set("subject", makeDoc("subject-a", true));
    const subject = renderPage({ id: "subject" });
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.next);
    expect(group.textContent).toContain("D10");
    expect(group.textContent).toContain("主题");
    expect(group.textContent).toContain(`· ${courseLineStrings.today}`);
    const switchButton = within(group).getByRole("button", { name: courseLineStrings.switchLesson });
    expect(switchButton).toBeTruthy();
    expect(switchButton.className).toContain("bear-btn-ghost");
    expect(switchButton.className).not.toContain("bear-btn-secondary");
    expect(within(group).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();
    const canvas = subject.container.querySelector<HTMLElement>(".bear-canvas")!;
    expect(canvas.hasAttribute("data-course-line")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    expect(canvas.hasAttribute("data-course-line")).toBe(false);
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await screen.findByRole("group", { name: courseLineStrings.label });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText(pluginsStrings.title)).toBeNull());
    const view = screen.getByRole("button", { name: canvasStrings.view });
    await userEvent.click(view);
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    expect(canvas.hasAttribute("data-course-line")).toBe(false);
    await userEvent.click(view);
    await screen.findByRole("group", { name: courseLineStrings.label });
    subject.unmount();
    docs.set("own", makeDoc(null, false));
    renderPage({ id: "own" });
    await screen.findByText(canvasStrings.emptyTitle);
    expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull();
    expect(clientMock.data.mock.calls.some((call: unknown[]) => (call[0] as { kind: string }).kind === "subject.outline")).toBe(true);
  });

  it("开关插件时卡片在画布里的坐标不变", async () => {
    docs.set("a", makeDoc("subject-a", true, [noteNode("n1", "笔记甲")]));
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { container } = renderPage();
    await screen.findByDisplayValue("笔记甲");
    const canvas = () => container.querySelector<HTMLElement>(".bear-canvas")!;
    const stored = () =>
      JSON.parse(window.localStorage.getItem("xuegen.canvas.view.a") ?? "null") as { y: number };
    const cardTop = () => (canvas().hasAttribute("data-course-line") ? 40 : 0) + stored().y;
    const before = cardTop();
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(canvas().hasAttribute("data-course-line")).toBe(false));
    await waitFor(() => expect(cardTop()).toBe(before));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(canvas().hasAttribute("data-course-line")).toBe(true));
    await waitFor(() => expect(cardTop()).toBe(before));
  });

  it("第一次取数先留出这一行的高度，没有课程时整行不出现", async () => {
    docs.set("a", makeDoc("subject-a", true));
    let resolveOutline: ((value: { ok: true; data: SubjectOutline }) => void) | null = null;
    deferredOutline = {
      promise: new Promise((resolve) => {
        resolveOutline = resolve;
      }),
      resolve: (value) => resolveOutline?.(value),
    };
    const { container } = renderPage();
    await screen.findByText(canvasStrings.emptyTitle);
    expect(container.querySelectorAll(".bear-course-line")).toHaveLength(1);
    expect(container.querySelector(".bear-canvas")?.hasAttribute("data-course-line")).toBe(true);
    expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull();
    const pending = deferredOutline;
    deferredOutline = null;
    outline = { subject: { id: "subject-a", title: "离散数学" }, courses: [], concepts: [] };
    await act(async () => {
      pending.resolve({ ok: true, data: outline });
      await pending.promise;
    });
    await waitFor(() => expect(container.querySelector(".bear-course-line")).toBeNull());
    expect(container.querySelector(".bear-canvas")?.hasAttribute("data-course-line")).toBe(false);
  });
});

describe("CanvasCourseLine 换一节和学这节", () => {
  it("选 D9 只换这一行不写文件，再点学这节用 D9 和课程 slug 调一次", async () => {
    const doc = makeDoc("subject-a", true, [noteNode("n1", "笔记")]);
    docs.set("a", doc);
    const onStudyCourse = vi.fn();
    renderPage({ onStudyCourse });
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    expect(within(menu).getByRole("button", { name: /D10/ }).getAttribute("aria-current")).toBe("true");
    await userEvent.click(within(menu).getByRole("button", { name: /D9/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    expect(onStudyCourse).not.toHaveBeenCalled();
    expect(patchCalls).toHaveLength(0);
    expect(JSON.stringify(docs.get("a"))).toBe(JSON.stringify(doc));
    const updated = lineGroup();
    expect(updated.textContent).toContain("D9");
    expect(updated.textContent).toContain("· 排在 12-25");
    await userEvent.click(within(updated).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() =>
      expect(clientMock.data.mock.calls.some((call: unknown[]) => {
        const request = call[0] as { kind: string; course?: string; lesson?: string };
        return request.kind === "canvas.startLesson" && request.course === "math" && request.lesson === "D9";
      })).toBe(true),
    );
    expect(onStudyCourse).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(clientMock.send.mock.calls.some((call: unknown[]) => {
        const request = call[0] as { type: string; materialId?: string; sectionId?: string; lesson?: string };
        return request.type === "canvas-teach" && request.materialId === "@lesson" && request.sectionId === "math/D9" && request.lesson === "math/D9";
      })).toBe(true),
    );
  });

  it("连点两下只调一次；agentReady 为假时不能点", async () => {
    docs.set("a", makeDoc("subject-a", true));
    const onStudyCourse = vi.fn();
    const first = renderPage({ onStudyCourse });
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    const study = within(group).getByRole("button", { name: courseLineStrings.studyLesson });
    fireEvent.click(study);
    fireEvent.click(study);
    await waitFor(() =>
      expect(clientMock.data.mock.calls.filter((call: unknown[]) => (call[0] as { kind: string }).kind === "canvas.startLesson")).toHaveLength(1),
    );
    expect(onStudyCourse).not.toHaveBeenCalled();
    expect(clientMock.send.mock.calls.filter((call: unknown[]) => (call[0] as { type: string }).type === "canvas-teach")).toHaveLength(1);
    first.unmount();
    resetTeachStore();
    const notReady = vi.fn();
    renderPage({ onStudyCourse: notReady, agentReady: false });
    const groupAgain = await screen.findByRole("group", { name: courseLineStrings.label });
    const disabled = within(groupAgain).getByRole("button", { name: courseLineStrings.studyLesson }) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    fireEvent.click(disabled);
    expect(notReady).not.toHaveBeenCalled();
  });

  it("两门课顶部能切换，切过去学这节用另一门的 slug", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("first", "证明写作", [outlineLesson("A1", "2026-12-30")]),
        outlineCourse("second", "离散数学", [outlineLesson("B1", TODAY)]),
      ],
      concepts: [],
    };
    todayData = [
      todayCourse("first", "证明写作", {
        nextLesson: todayLesson("A1", "2026-12-30"),
        defaultLesson: todayLesson("A1", "2026-12-30"),
      }),
      todayCourse("second", "离散数学", {
        todayLesson: todayLesson("B1", TODAY),
        nextLesson: todayLesson("B1", TODAY),
        defaultLesson: todayLesson("B1", TODAY),
      }),
    ];
    docs.set("a", makeDoc("subject-a", true));
    const onStudyCourse = vi.fn();
    renderPage({ onStudyCourse });
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain("B1");
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: "证明写作" }));
    await waitFor(() => expect(lineGroup().textContent).toContain("A1"));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() =>
      expect(clientMock.data.mock.calls.some((call: unknown[]) => {
        const request = call[0] as { kind: string; course?: string; lesson?: string };
        return request.kind === "canvas.startLesson" && request.course === "first" && request.lesson === "A1";
      })).toBe(true),
    );
    expect(onStudyCourse).not.toHaveBeenCalled();
  });

  it("选学过的只显示学过了，没有学这节；全学完写这门课学完了；没有课整行不出现；取数失败能再试一次", async () => {
    docs.set("a", makeDoc("subject-a", true));
    const first = renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    const learnedGroup = within(menu).getByRole("group", { name: courseLineStrings.learnedGroup });
    await userEvent.click(within(learnedGroup).getByRole("button", { name: /D7/ }));
    await waitFor(() => expect(lineGroup().textContent).toContain(courseLineStrings.learned));
    const done = lineGroup();
    expect(done.textContent).toContain("✓");
    expect(done.textContent).toContain("D7");
    expect(within(done).queryByRole("button", { name: courseLineStrings.studyLesson })).toBeNull();
    expect(within(done).getByRole("button", { name: courseLineStrings.switchLesson })).toBeTruthy();
    first.unmount();

    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [outlineCourse("math", "离散数学", [outlineLesson("D1", "2026-12-01", { done: true })])],
      concepts: [],
    };
    todayData = [todayCourse("math", "离散数学")];
    renderPage();
    await waitFor(() => expect(lineGroup().textContent).toContain(courseLineStrings.allDone));
    expect(within(lineGroup()).queryByRole("button", { name: courseLineStrings.studyLesson })).toBeNull();
    cleanup();

    outline = { subject: { id: "subject-a", title: "离散数学" }, courses: [], concepts: [] };
    todayData = [];
    const { container } = renderPage();
    await waitFor(() => expect(container.querySelector(".bear-course-line")).toBeNull());
    cleanup();

    setupMath();
    failRead = true;
    renderPage();
    const failed = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(failed.textContent).toContain(courseLineStrings.loadFailed);
    const retryButton = within(failed).getByRole("button", { name: courseLineStrings.retry });
    expect(retryButton.className).toContain("bear-btn-secondary");
    failRead = false;
    await userEvent.click(retryButton);
    await waitFor(() => expect(lineGroup().textContent).toContain("D10"));
    expect(screen.queryByText(courseLineStrings.loadFailed)).toBeNull();
  });

  it("打开、换一节、关插件全程不发模型请求也不写课程页", async () => {
    docs.set("a", makeDoc("subject-a", true));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: /D9/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    expect(patchCalls).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
    await userEvent.click(screen.getByRole("switch", { name: "课程进度" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: courseLineStrings.label })).toBeNull());
    expect(clientMock.send).not.toHaveBeenCalled();
    const kinds = clientMock.data.mock.calls.map((call: unknown[]) => (call[0] as { kind: string }).kind);
    expect(kinds.filter((kind) => kind !== "canvas.list" && kind !== "canvas.read" && kind !== "canvas.patch" && kind !== "subject.outline" && kind !== "course.today")).toEqual([]);
  });

  it("打开菜单方向键能走，Esc 关掉焦点回换一节，画布选中不变", async () => {
    docs.set("a", makeDoc("subject-a", true, [noteNode("n1", "笔记甲")]));
    const { container } = renderPage();
    await screen.findByDisplayValue("笔记甲");
    fireEvent.click(container.querySelector('[data-node-slot="n1"] .bear-node-head')!);
    await waitFor(() => expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull());
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    const trigger = within(group).getByRole("button", { name: courseLineStrings.switchLesson });
    await userEvent.click(trigger);
    await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    const focused = document.activeElement as HTMLElement;
    expect(focused.tagName).toBe("BUTTON");
    fireEvent.keyDown(focused, { key: "ArrowDown" });
    expect(document.activeElement).not.toBe(focused);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    expect(document.activeElement).toBe(trigger);
    expect(container.querySelector(".bear-node[data-selected]")).not.toBeNull();
  });

  it("刷新失败时已经有一行也按没读出来显示", async () => {
    docs.set("a", makeDoc("subject-a", true));
    renderPage();
    await screen.findByRole("group", { name: courseLineStrings.label });
    failRead = true;
    const listeners = clientMock.listeners;
    expect(listeners.length).toBeGreaterThan(0);
    act(() => {
      for (const listener of [...listeners]) listener({ type: "vault-changed" });
    });
    await screen.findByText(courseLineStrings.loadFailed);
  });

  it("主题里的公式照现有做法显示", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("math", "离散数学", [
          outlineLesson("D10", TODAY, { content: String.raw`Ch5 §5.4：$\sqrt2$ 的证明` }),
        ]),
      ],
      concepts: [],
    };
    const current = todayLesson("D10", TODAY, { content: String.raw`Ch5 §5.4：$\sqrt2$ 的证明` });
    todayData = [
      todayCourse("math", "离散数学", {
        todayLesson: current,
        nextLesson: current,
        defaultLesson: current,
      }),
    ];
    docs.set("a", makeDoc("subject-a", true));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.querySelector(".katex")).not.toBeNull();
    expect(group.textContent).not.toContain("$");
  });
});

describe("CanvasCourseLine 在学和旧的上课", () => {
  function entry(course: string, lesson: string): CanvasLessonEntry {
    return {
      course,
      lesson,
      topic: `${lesson} 主题`,
      sections: [],
      missing: [],
      at: NOW,
    };
  }

  function docWith(
    learning: string | undefined,
    lessons: Record<string, CanvasLessonEntry>,
  ): CanvasDoc {
    const doc = makeDoc("subject-a", true);
    return {
      ...doc,
      xuegen: {
        ...doc.xuegen,
        ...(learning === undefined ? {} : { learning }),
        lessons,
      },
    };
  }

  it("画布文档里的 learning 写「在学」，右边只有换一节；菜单里在学和 lessons 里的课次是 ◐，日期照旧", async () => {
    docs.set("a", docWith("math/D9", { "math/D9": entry("math", "D9"), "math/D10": entry("math", "D10") }));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.learning);
    expect(group.textContent).toContain("D9");
    expect(group.textContent).toContain("D9 主题");
    expect(group.querySelector(".bear-course-line-date")).toBeNull();
    expect(within(group).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();
    expect(within(group).getByRole("button", { name: courseLineStrings.switchLesson })).toBeTruthy();
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    const d9 = within(menu).getByRole("button", { name: /D9/ });
    const d10 = within(menu).getByRole("button", { name: /D10/ });
    expect(d9.querySelector(".bear-course-menu-mark")?.textContent).toBe("◐");
    expect(d9.querySelector(".bear-course-menu-date")?.textContent).toBe("12-25");
    expect(d10.querySelector(".bear-course-menu-mark")?.textContent).toBe("◐");
    expect(d10.querySelector(".bear-course-menu-date")?.textContent).toBe(courseLineStrings.today);
  });

  it("换一节选别的写下一节和学这节，选回在学的那节写回在学", async () => {
    docs.set("a", docWith("math/D9", { "math/D9": entry("math", "D9") }));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: /D10/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    expect(lineGroup().textContent).toContain(courseLineStrings.next);
    expect(lineGroup().textContent).toContain("D10");
    expect(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();
    await userEvent.click(within(lineGroup()).getByRole("button", { name: courseLineStrings.switchLesson }));
    const again = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(again).getByRole("button", { name: /D9/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    expect(lineGroup().textContent).toContain(courseLineStrings.learning);
    expect(lineGroup().textContent).not.toContain(courseLineStrings.next);
    expect(within(lineGroup()).getByRole("button", { name: courseLineStrings.studyLesson })).toBeTruthy();
  });

  it("在学的那节在课程页打了勾就不再写在学", async () => {
    outline = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("math", "离散数学", [
          outlineLesson("D9", "2026-12-25", { done: true }),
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
        doneLessons: ["D9"],
      }),
    ];
    docs.set("a", docWith("math/D9", { "math/D9": entry("math", "D9") }));
    renderPage();
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).not.toContain(courseLineStrings.learning);
    expect(group.textContent).toContain(courseLineStrings.next);
    expect(group.textContent).toContain("D10");
  });

  it("今天开过的旧上课是 D9 时顶上默认 D9，learning 的课优先", async () => {
    const outlineWithTwo = {
      subject: { id: "subject-a", title: "离散数学" },
      courses: [
        outlineCourse("first", "第一门", [outlineLesson("A1", "2026-12-30")]),
        outlineCourse("math", "离散数学", [
          outlineLesson("D8", "2026-12-20"),
          outlineLesson("D9", "2026-12-25"),
        ]),
      ],
      concepts: [],
    };
    outline = outlineWithTwo;
    todayData = [
      todayCourse("first", "第一门", {
        todayLesson: todayLesson("A1", "2026-12-30"),
        nextLesson: todayLesson("A1", "2026-12-30"),
        defaultLesson: todayLesson("A1", "2026-12-30"),
      }),
      todayCourse("math", "离散数学", {
        nextLesson: todayLesson("D8", "2026-12-20"),
        defaultLesson: todayLesson("D8", "2026-12-20"),
      }),
    ];
    docs.set("a", docWith(undefined, {}));
    const opened = renderPage({
      courseFiles: { math: "today-d9" },
      courseLessonSessions: { math: { day: TODAY, lessons: { D9: "today-d9" } } },
    });
    let group = await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(group.textContent).toContain("D9"));
    expect(group.textContent).toContain("排在 12-25");
    expect(group.textContent).toContain(courseLineStrings.studyLesson);
    opened.unmount();

    docs.set("a", docWith("math/D9", { "math/D9": entry("math", "D9") }));
    renderPage({
      courseFiles: { math: "today-d10" },
      courseLessonSessions: { math: { day: TODAY, lessons: { D10: "today-d10" } } },
    });
    group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain(courseLineStrings.learning);
    expect(group.textContent).toContain("D9");
  });
});
