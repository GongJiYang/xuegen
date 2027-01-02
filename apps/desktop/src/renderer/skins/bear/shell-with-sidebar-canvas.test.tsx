import "./test-element-animate.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { useContext, useEffect, type ComponentType, type JSX } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLearningRef,
  type CanvasLessonEntry,
  type CanvasLessonSection,
  type CanvasListItem,
  type CanvasPatch,
  type CanvasTrashEntry,
} from "@shared/canvas-doc.js";
import { buildConceptNode } from "@shared/canvas-concept.js";
import { CANVAS_TYPES } from "@shared/canvas-types.js";
import { buildFoldNode } from "@shared/canvas-fold.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { setTodayOverride, todayKey } from "../../core/today.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { useVaultReloadAll, VaultReloadProvider } from "../../core/board/reload-registry.js";
import { DomainsSinkContext, TilesSinkContext, type DomainsSink } from "./tiles-context.js";
import { Thread } from "./slots.js";
import type { PinBoard } from "../../core/chat/pin-board.js";

const NOW = "2026-12-22T09:00:00.000Z";
const clientMock = vi.hoisted(() => ({ data: vi.fn(), send: vi.fn() }));

function titleWithType(title: string, type: CanvasListItem["type"] = "note"): string {
  const name = CANVAS_TYPES.find((entry) => entry.id === type)?.name ?? type;
  return `${title} · ${name}`;
}

async function switchRowType(row: Element, target: CanvasListItem["type"]): Promise<void> {
  const more = row.querySelector<HTMLButtonElement>(".bear-side-row-more");
  if (more === null) throw new Error("no more button");
  await userEvent.click(more);
  await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.switchType(target) }));
}

async function trashRow(row: Element): Promise<void> {
  const more = row.querySelector<HTMLButtonElement>(".bear-side-row-more");
  if (more === null) throw new Error("no more button");
  await userEvent.click(more);
  await userEvent.click(await screen.findByRole("menuitem", { name: canvasStrings.moveToTrash }));
}

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: () => () => undefined,
}));

vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string }) => <div className="fake-subject-page" data-id={props.subjectId} />,
}));

const cardRenders = vi.hoisted(() => ({ byId: {} as Record<string, number> }));

vi.mock("./canvas-page-card.js", async (importOriginal) => {
  const actual = await importOriginal<{ CanvasPageCard: ComponentType<CanvasPageCardProps> }>();
  const React = await import("react");
  const Actual = actual.CanvasPageCard;
  const Tracked = function Tracked(props: CanvasPageCardProps) {
    cardRenders.byId[props.node.id] = (cardRenders.byId[props.node.id] ?? 0) + 1;
    return React.createElement(Actual, props);
  };
  return { ...actual, CanvasPageCard: React.memo(Tracked) };
});

import type { CanvasPageCardProps } from "./canvas-page-card.js";
import { ShellWithSidebar } from "./shell-with-sidebar.js";

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let trashItems: CanvasTrashEntry[];
let nextCreate: number;
let trashSuffix: string;
let restoreAs: string | null;
let readErrors: Map<string, string>;
let trashedDocs: Map<string, CanvasDoc>;
let subjectOutline: SubjectOutline;
let subjectToday: CourseToday[];
let openSubjectResult: ((subject: string) => Promise<unknown>) | null;
let startLessonSections: Record<string, CanvasLessonSection[]>;

function makeDoc(title = "画布", text = ""): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject: null, now: NOW });
  if (text === "") return doc;
  return {
    ...doc,
    nodes: [
      { id: "n1", type: "text", x: 0, y: 0, width: 340, height: 80, text, xuegen: { kind: "note", shape: "box" } },
    ],
    rest: emptyRest(),
  };
}

function makeConceptDoc(): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  const node = buildConceptNode({
    id: "a",
    x: 0,
    y: 0,
    path: "wiki/knowledge/concepts/demo/010-alpha.md",
    title: "甲概念",
    summary: "甲定义。",
    course: "demo",
    chapter: "Ch1",
    section: "§1.1",
    pages: "pp.1–2",
    lesson: "D5",
    lessonDate: "2026-12-01",
  });
  return { ...doc, nodes: [node], rest: emptyRest() };
}

const LESSON_GROUPS: SessionGroup[] = [
  {
    date: "2026-12-01",
    label: "12-01",
    rows: [
      {
        file: "d5.md",
        time: "10:00",
        kind: "course",
        slug: "demo",
        tag: "演示",
        title: "D5 课",
        question: null,
        count: 1,
        current: false,
      },
    ],
  },
];

beforeEach(() => {
  docs = new Map();
  listItems = [];
  trashItems = [];
  nextCreate = 1;
  trashSuffix = "";
  restoreAs = null;
  readErrors = new Map();
  trashedDocs = new Map();
  subjectOutline = { subject: { id: "empty", title: "空" }, courses: [], concepts: [] };
  subjectToday = [];
  openSubjectResult = null;
  startLessonSections = {};
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "canvas.startLesson") {
      const id = request.id as string;
      const course = request.course as string;
      const lesson = request.lesson as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const key = `${course}/${lesson}`;
      const outlineCourse = subjectOutline.courses.find((item) => item.slug === course);
      const outlineLesson = outlineCourse?.lessons.find((item) => item.id === lesson);
      const topic = outlineLesson?.content ?? `${lesson} 主题`;
      const existing = current.xuegen.lessons?.[key];
      const sections = existing?.sections ?? startLessonSections[key] ?? [];
      const entry: CanvasLessonEntry = existing ?? {
        course,
        lesson,
        topic,
        sections,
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
      listItems = listItems.map((item) =>
        item.id === id ? { ...item, learning: { course, lesson, topic } } : item,
      );
      return Promise.resolve({
        ok: true,
        data: { course, lesson, topic, sections: entry.sections, missing: entry.missing },
      });
    }
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: subjectOutline });
    if (kind === "canvas.openSubject") {
      if (openSubjectResult !== null) return openSubjectResult(request.subject as string);
      return Promise.resolve({ ok: false, code: "unknown", error: "no openSubject" });
    }
    if (kind === "course.today") return Promise.resolve({ ok: true, data: subjectToday });
    if (kind === "course.recordStatus") return Promise.resolve({
      ok: true,
      data: {
        exists: true,
        pending: false,
        done: false,
        verified: false,
        left: null,
        summary: null,
        text: null,
        feedback: null,
      },
    });
    if (kind === "canvas.read") {
      const id = request.id as string;
      const error = readErrors.get(id);
      if (error !== undefined) return Promise.resolve({ ok: false, code: "invalid-request", error });
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "wiki.read") {
      const path = request.path as string;
      return Promise.resolve({
        ok: true,
        data: { path, title: "甲概念", markdown: "# 甲概念\n\n## Definition\n\n甲定义。" },
      });
    }
    if (kind === "canvas.create") {
      const id = `new-${nextCreate}`;
      nextCreate += 1;
      const doc = makeDoc("");
      docs.set(id, doc);
      listItems = [{ id, title: "", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }, ...listItems];
      return Promise.resolve({ ok: true, data: { id, doc } });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const patch = request.patch as CanvasPatch;
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      if (patch.type !== undefined) {
        const nextType =
          patch.type === null
            ? result.doc.xuegen.home === true || result.doc.nodes.some((node) => node.xuegen.kind === "material")
              ? "book"
              : "note"
            : patch.type;
        listItems = listItems.map((item) => (item.id === id ? { ...item, type: nextType } : item));
      }
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "canvas.trash") {
      const id = request.id as string;
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      docs.delete(id);
      const entryId = `${id}${trashSuffix}`;
      trashedDocs.set(entryId, doc);
      const entry = { ...(listItems.find((item) => item.id === id) ?? { id, title: doc.xuegen.title, subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }), id: entryId };
      listItems = listItems.filter((item) => item.id !== id);
      trashItems = [...trashItems, entry];
      return Promise.resolve({ ok: true, data: { id: entryId, file: "" } });
    }
    if (kind === "canvas.trashList") return Promise.resolve({ ok: true, data: trashItems });
    if (kind === "canvas.restore") {
      const id = request.id as string;
      const entry = trashItems.find((item) => item.id === id);
      if (entry === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "回收站里没有这张画布。" });
      trashItems = trashItems.filter((item) => item.id !== id);
      const restoredId = restoreAs ?? id;
      docs.set(restoredId, docs.get(id) ?? trashedDocs.get(id) ?? makeDoc(entry.title));
      listItems = [{ ...entry, id: restoredId }, ...listItems];
      return Promise.resolve({ ok: true, data: { id: restoredId, file: "" } });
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
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function DomainsPlanbook({ domains }: { domains: DomainsSink["domains"] }): JSX.Element {
  const setDomains = useContext(DomainsSinkContext);
  useEffect(() => {
    setDomains?.({ domains, open: vi.fn(), bookSubjects: {} });
  }, [setDomains, domains]);
  return <div className="fake-planbook" />;
}

function props(overrides: Partial<ShellProps> = {}): ShellProps {
  return {
    children: null,
    tabs: {
      items: [{ key: "control", label: "总控", active: true, busy: false }],
      onPick: vi.fn(),
    },
    sessionTitle: null,
    control: { mood: "idle" },
    contextUsage: contextUsageView({ tokens: 52_000, contextWindow: 128_000, percent: 40.6 }, false, vi.fn()),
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
    },
    agentStatus: "ready",
    notices: [],
    onDismissNotice: vi.fn(),
    tools: [{ id: "progress", name: strings.tools.progress, shortcut: "1" }],
    activeTool: null,
    onOpenTool: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    onPrompt: vi.fn(),
    panels: SAMPLE_PANELS,
    planbook: <div className="fake-planbook" />,
    chatOpen: false,
    onToggleChat: vi.fn(),
    ...overrides,
  };
}


async function waitNoteText(text: string): Promise<void> {
  await waitFor(() => {
    const notes = [...document.querySelectorAll(".bear-canvas .bear-note-md")];
    expect(notes.some((note) => (note.textContent ?? "").trim() === text)).toBe(true);
  });
}
describe("ShellWithSidebar 画布页", () => {
  it("点 ＋ 新建画布笔记，请求带 type: note，打开后光标进标题框", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(screen.getByRole("button", { name: navStrings.create }));
    await userEvent.click(screen.getByRole("menuitem", { name: new RegExp(CANVAS_TYPES[0]!.name) }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.create", type: "note" }));
    await waitFor(() => expect(container.querySelector('.bear-side-row[data-key="canvas:new-1"]')).not.toBeNull());
    const input = await screen.findByRole("textbox", { name: navStrings.nameLabel });
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.closest('.bear-side-row')?.getAttribute("data-key")).toBe("canvas:new-1");
    expect(container.querySelector(".bear-canvas-page-title input")).toBeNull();
  });

  it("没有画布时中间的新建画布按钮也传 type: note 并聚焦标题", async () => {
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    const { container } = render(<ShellWithSidebar {...props()} />);
    const button = await screen.findByRole("button", { name: canvasStrings.newCanvas });
    await userEvent.click(button);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.create", type: "note" }));
    const input = await screen.findByPlaceholderText(canvasStrings.titlePlaceholder);
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("画布菜单换用法成功提示可撤销，撤销恢复类型并收起提示", async () => {
    const doc = makeDoc("甲");
    docs.set("a", { ...doc, xuegen: { ...doc.xuegen, type: "note" } });
    listItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle(titleWithType("甲"));
    const row = container.querySelector('.bear-side-row[data-key="canvas:a"]')!;
    await switchRowType(row, "book");
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.typeChanged("book"));
    await screen.findByTitle(titleWithType("甲", "book"));
    expect(docs.get("a")?.xuegen.type).toBe("book");
    await userEvent.click(within(toast).getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(docs.get("a")?.xuegen.type).toBe("note");
    await screen.findByTitle(titleWithType("甲"));
  });

  it("换的不是正在看的那张时不跳走", async () => {
    const docA = makeDoc("甲", "甲");
    const docB = makeDoc("乙", "乙");
    docs.set("a", { ...docA, xuegen: { ...docA.xuegen, type: "note" } });
    docs.set("b", { ...docB, xuegen: { ...docB.xuegen, type: "note" } });
    listItems = [
      { id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, type: "note", created: NOW, updated: "2026-12-21T09:00:00.000Z", worked: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    await waitNoteText("甲");
    const row = container.querySelector('.bear-side-row[data-key="canvas:b"]')!;
    await switchRowType(row, "book");
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.typeChanged("book"));
    await screen.findByTitle(titleWithType("乙", "book"));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a");
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(container.querySelector(".bear-canvas-title-btn")?.textContent).toContain("甲");
    expect(document.querySelector(".bear-canvas .bear-note-md")?.textContent).toContain("甲");
  });

  it("换用法失败提示这一次的原因，没有撤销，再失败写新的原因", async () => {
    const doc = makeDoc("甲");
    docs.set("a", { ...doc, xuegen: { ...doc.xuegen, type: "note" } });
    listItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle(titleWithType("甲"));
    readErrors.set("a", "第一次没写成");
    const row = container.querySelector('.bear-side-row[data-key="canvas:a"]')!;
    await switchRowType(row, "book");
    const first = await screen.findByRole("status");
    expect(first.textContent).toBe(canvasStrings.changeTypeFailed("第一次没写成"));
    expect(within(first).queryByRole("button", { name: canvasStrings.undo })).toBeNull();
    readErrors.set("a", "第二次没写成");
    await switchRowType(row, "book");
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(canvasStrings.changeTypeFailed("第二次没写成")),
    );
  });

  it("同一张画布正在换的时候连点两下只换一次", async () => {
    const doc = makeDoc("甲");
    docs.set("a", { ...doc, xuegen: { ...doc.xuegen, type: "note" } });
    listItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }];
    const baseImpl = clientMock.data.getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    clientMock.data.mockImplementation(async (request: Record<string, unknown>) => {
      if (request.kind === "canvas.read" && request.id === "a") await gate;
      return baseImpl(request);
    });
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle(titleWithType("甲"));
    const row = container.querySelector('.bear-side-row[data-key="canvas:a"]')!;
    const clickChange = async (): Promise<void> => {
      await switchRowType(row, "book");
    };
    await clickChange();
    await clickChange();
    release();
    await screen.findByRole("status");
    const requests = clientMock.data.mock.calls.map((call: Record<string, unknown>[]) => call[0] as Record<string, unknown>);
    expect(requests.filter((request) => request.kind === "canvas.read" && request.id === "a")).toHaveLength(1);
    expect(requests.filter((request) => request.kind === "canvas.patch" && request.id === "a")).toHaveLength(1);
  });

  it("课程会话里点画布不切回总控，右侧学习栏隐藏，返回对话回到会话", async () => {
    docs.set("a", makeDoc("画布甲", "甲"));
    listItems = [{ id: "a", title: "画布甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    const onPick = vi.fn();
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick,
    };
    const { container } = render(<ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM" })} />);
    const row = await screen.findByTitle(titleWithType("画布甲"));
    await userEvent.click(row);
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(
      container.querySelector(".bear-study-slot")?.querySelector(".bear-study, .bear-study-show"),
    ).toBeNull();
    const back = screen.getByRole("button", { name: "返回对话" });
    await userEvent.click(back);
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false);
  });

  it("删整张画布提示已移到回收站可撤销；删当前这张打开下一张", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    docs.set("b", makeDoc("乙", "乙"));
    listItems = [
      { id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, type: "note", created: NOW, updated: "2026-12-21T09:00:00.000Z", worked: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(await screen.findByTitle(titleWithType("甲")));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitNoteText("甲");
    const row = screen
      .getAllByTitle(titleWithType("甲"))
      .map((element) => element.closest(".bear-side-row"))
      .find((element) => element !== null);
    if (row === null || row === undefined) throw new Error("no row");
    await trashRow(row);
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.trashedCanvas);
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b");
    await waitNoteText("乙");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(listItems.some((item) => item.id === "a")).toBe(true));
  });

  it("回收站计数把画布算进去，回收站页有画布组", async () => {
    docs.set("a", makeDoc("甲"));
    listItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }];
    trashItems = [{ id: "t1", title: "旧画布", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 }];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await waitFor(() => expect(screen.getByTitle("回收站").textContent).toBe("回收站 · 1"));
    await userEvent.click(screen.getByTitle("回收站"));
    expect(await screen.findByText("旧画布")).toBeTruthy();
    expect(screen.getByText(canvasStrings.trashNote)).toBeTruthy();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("trash");
  });

  it("删没打开的、不在画布页时也提示已移到回收站并可撤销", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    docs.set("b", makeDoc("乙", "乙"));
    listItems = [
      { id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, type: "note", created: NOW, updated: "2026-12-21T09:00:00.000Z", worked: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    const row = (await screen.findByTitle(titleWithType("乙"))).closest(".bear-side-row");
    if (row === null) throw new Error("no row");
    await trashRow(row);
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.trashedCanvas);
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(listItems.some((item) => item.id === "b")).toBe(true));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b");
  });

  it("回收站重名时撤销用回收站条目 id，恢复后打开返回的新号", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    docs.set("b", makeDoc("乙", "乙"));
    listItems = [
      { id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: "2026-12-22T09:00:00.000Z", worked: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, type: "note", created: NOW, updated: "2026-12-21T09:00:00.000Z", worked: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    trashSuffix = "-2";
    restoreAs = "a-3";
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(await screen.findByTitle(titleWithType("甲")));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await waitNoteText("甲");
    const row = screen
      .getAllByTitle(titleWithType("甲"))
      .map((element) => element.closest(".bear-side-row"))
      .find((element) => element !== null);
    if (row === null || row === undefined) throw new Error("no row");
    await trashRow(row);
    await screen.findByRole("status");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a-3"));
    const restoreCall = clientMock.data.mock.calls
      .map((call: Record<string, unknown>[]) => call[0] as Record<string, unknown>)
      .find((request) => request.kind === "canvas.restore");
    expect(restoreCall).toEqual({ kind: "canvas.restore", id: "a-2" });
    await waitNoteText("甲");
  });

  it("文件被外面删掉只显示这张画布不在了，不出撤销", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    listItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    window.localStorage.setItem("xuegen.canvas.current", "a");
    function Reloader(): JSX.Element {
      const reload = useVaultReloadAll();
      return <button type="button" className="reload-all" onClick={() => reload()}>reload</button>;
    }
    const { container } = render(
      <VaultReloadProvider>
        <ShellWithSidebar {...props()} />
        <Reloader />
      </VaultReloadProvider>,
    );
    await userEvent.click(await screen.findByTitle(titleWithType("甲")));
    await waitNoteText("甲");
    listItems = [];
    readErrors.set("a", "找不到画布。");
    await userEvent.click(container.querySelector<HTMLButtonElement>(".reload-all")!);
    expect(await screen.findByText(canvasStrings.missing)).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.undo })).toBeNull();
    expect(container.querySelector(".bear-canvas-toast")).toBeNull();
  });

  it("回收站恢复画布后用返回的新号打开", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    trashItems = [{ id: "a", title: "甲", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    restoreAs = "a-2";
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(screen.getByTitle("回收站"));
    await screen.findByText(canvasStrings.trashNote);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.trashRestore }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a-2");
    await waitNoteText("甲");
  });

  it("收起来的卡点「制卡」把提示词发给这门课的会话并切到会话页", async () => {
    const doc = emptyCanvasDoc({ title: "画布", subject: "subject-a", now: NOW });
    const key = "math/D10";
    const withFold: CanvasDoc = {
      ...doc,
      nodes: [
        buildFoldNode({
          id: "fold-1",
          lesson: key,
          topic: "强归纳",
          open: false,
          at: NOW,
          x: 100,
          y: 100,
        }),
      ],
      rest: emptyRest(),
      xuegen: {
        ...doc.xuegen,
        learning: key,
        plugins: { course: true },
        lessons: {
          [key]: {
            course: "math",
            lesson: "D10",
            courseTitle: "离散数学",
            topic: "强归纳",
            sections: [],
            missing: [],
            at: NOW,
            finish: { record: "2026-12-28-01", at: NOW, undoable: true },
          },
        },
      },
    };
    docs.set("c", withFold);
    listItems = [{ id: "c", title: "画布", subject: "subject-a", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    const onCourseRequest = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...props({
          sessions: { ...props().sessions, onCourseRequest },
        })}
      />,
    );
    await userEvent.click(await screen.findByTitle(titleWithType("画布")));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    const make = await screen.findByRole("button", { name: canvasStrings.foldMakeCards });
    await userEvent.click(make);
    await waitFor(() => expect(onCourseRequest).toHaveBeenCalledTimes(1));
    const [slug, text] = onCourseRequest.mock.calls[0]!;
    expect(slug).toBe("math");
    expect(text).toContain("/skill:wiki-save 按「课程卡」起草 离散数学 D10（强归纳）的卡");
    await waitFor(() => expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false));
  });

  it("外壳重画和 agentReady 变化都不让讲解卡重画", async () => {
    const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
    const card: CanvasDocNode = {
      id: "c1",
      type: "text",
      x: 100,
      y: 100,
      width: 480,
      height: 200,
      text: "## 归纳",
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title: "归纳", covers: [], paragraphs: ["正文"], terms: [] },
        summary: "小结",
        source: { material: "@lesson", section: "math/D10", title: "归纳" },
        at: NOW,
      },
    };
    docs.set("c", { ...doc, nodes: [card], rest: emptyRest() });
    listItems = [{ id: "c", title: "画布", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "c");
    const base = props();
    const sessions = { ...base.sessions, onCourseRequest: vi.fn() };
    const panels = { ...base.panels, today: { ...base.panels.today, agentReady: true } };
    const shellProps = props({ panels, sessions });
    const view = render(<ShellWithSidebar {...shellProps} />);
    await waitFor(() => expect(cardRenders.byId["c1"] ?? 0).toBeGreaterThan(0));
    cardRenders.byId = {};
    view.rerender(<ShellWithSidebar {...shellProps} />);
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
    const nextPanels = { ...panels, today: { ...panels.today, agentReady: false } };
    view.rerender(<ShellWithSidebar {...{ ...shellProps, panels: nextPanels }} />);
    expect(cardRenders.byId["c1"] ?? 0).toBe(0);
  });

  it("画布概念卡点「看那节课的对话」跳到会话页并把文件交给 onPick", async () => {
    docs.set("c", makeConceptDoc());
    listItems = [{ id: "c", title: "画布", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    const onPick = vi.fn();
    const onOpenCourse = vi.fn();
    const onCourseRequest = vi.fn();
    const courseFiles = { demo: "d5.md" };
    const { container } = render(
      <ShellWithSidebar
        {...props({
          sessions: {
            ...props().sessions,
            groups: LESSON_GROUPS,
            current: "other.md",
            courseFiles,
            onPick,
            onOpenCourse,
            onCourseRequest,
          },
        })}
      />,
    );
    await userEvent.click(await screen.findByTitle(titleWithType("画布")));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(await screen.findByRole("button", { name: conceptStrings.openLessonSession }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull());
    expect(onPick).toHaveBeenCalledWith("d5.md");
    expect(onOpenCourse).not.toHaveBeenCalled();
    expect(onCourseRequest).not.toHaveBeenCalled();
    expect(courseFiles).toEqual({ demo: "d5.md" });
  });

  it("画布概念卡的目标就是当前会话时也离开画布", async () => {
    docs.set("c", makeConceptDoc());
    listItems = [{ id: "c", title: "画布", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 1 }];
    const onPick = vi.fn();
    const { container } = render(
      <ShellWithSidebar
        {...props({
          sessions: {
            ...props().sessions,
            groups: LESSON_GROUPS,
            current: "d5.md",
            onPick,
          },
        })}
      />,
    );
    await userEvent.click(await screen.findByTitle(titleWithType("画布")));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await userEvent.click(await screen.findByRole("button", { name: conceptStrings.openLessonSession }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBeNull());
    expect(onPick).toHaveBeenCalledWith("d5.md");
  });

  it.each(["canvas", "learning"] as const)("停在 %s 页时挂隐藏的总控面板送侧栏数据，到了也不卸", async (page) => {
    window.localStorage.setItem("xuegen.nav.page", page);
    let mounts = 0;
    function SinkPlanbook(): JSX.Element {
      const setTiles = useContext(TilesSinkContext);
      const setDomains = useContext(DomainsSinkContext);
      useEffect(() => {
        mounts += 1;
        setTiles?.([{ key: "today", value: "2", sub: "", warn: false }]);
        setDomains?.({
          domains: [{ id: "ctm", title: "计算理论", courses: ["ctm"] }],
          open: () => undefined,
          bookSubjects: {},
        });
      }, [setTiles, setDomains]);
      return (
        <div className="fake-planbook">
          <button type="button">inside</button>
        </div>
      );
    }
    const { container } = render(
      <ShellWithSidebar
        {...props({
          planbook: <SinkPlanbook />,
          sessions: {
            ...props().sessions,
            groups: [
              {
                date: "2026-12-22",
                label: "今天",
                rows: [
                  {
                    file: "f1",
                    time: "09:00",
                    kind: "course",
                    slug: "ctm",
                    tag: "CTM",
                    title: "D1 范式",
                    count: 1,
                    question: null,
                    current: false,
                  },
                ],
              },
            ],
          },
        })}
      />,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "计算理论" })).toBeTruthy());
    const planbook = container.querySelector(".fake-planbook");
    expect(planbook).not.toBeNull();
    const keeper = planbook?.closest("[hidden]");
    expect(keeper).not.toBeNull();
    expect(keeper?.getAttribute("aria-hidden")).toBe("true");
    expect(mounts).toBe(1);
    await waitFor(() => expect(container.querySelector('.bear-side-rail [aria-label^="总控"]')?.getAttribute("aria-label")).toContain("2"));
    expect(container.querySelector(".fake-planbook")).toBe(planbook);
    expect(mounts).toBe(1);
  });

  it("科目画布页顶栏写科目名，右上角是「科目资料」进科目页，没有返回对话和上下文；自己建的画布照旧", async () => {
    const home = makeDoc("画布");
    docs.set("home-1", { ...home, xuegen: { ...home.xuegen, subject: "discrete-math", home: true } });
    docs.set("own-1", makeDoc("自己的"));
    listItems = [
      { id: "home-1", title: "画布", subject: "discrete-math", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, home: true },
      { id: "own-1", title: "自己的", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 },
    ];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const domains = [{ id: "discrete-math", title: "离散数学" }];
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <DomainsPlanbook domains={domains} /> })} />,
    );
    await waitFor(() => expect(container.querySelector(".bear-title")?.textContent).toContain("离散数学"));
    expect(container.querySelector(".bear-canvas-page-title")).toBeNull();
    expect(screen.getByRole("button", { name: subjectStrings.materialsTop })).toBeTruthy();
    expect(screen.queryByRole("button", { name: learningStrings.returnChat })).toBeNull();
    expect(screen.queryByRole("button", { name: /上下文/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: subjectStrings.materialsTop }));
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("subject");
    expect(container.querySelector(".fake-subject-page")?.getAttribute("data-id")).toBe("discrete-math");
    cleanup();
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "own-1");
    const own = render(<ShellWithSidebar {...props()} />);
    await waitFor(() => expect(own.container.querySelector(".bear-title")?.textContent).toContain(canvasStrings.groupTitle));
    await waitFor(() => expect(own.container.querySelector(".bear-canvas-page-title")).not.toBeNull());
    expect(own.container.querySelector(".bear-canvas-title-btn")?.textContent).toContain("自己的");
    expect(screen.getByRole("button", { name: learningStrings.returnChat })).toBeTruthy();
    expect(screen.queryByRole("button", { name: subjectStrings.materialsTop })).toBeNull();
    expect(screen.queryByRole("button", { name: /上下文/ })).toBeNull();
  });

  it("侧栏「画布」一组去掉科目画布，科目已不在侧栏时仍列出；只有科目画布的科目在「科目」里有它", async () => {
    listItems = [
      { id: "own-1", title: "自己的", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 },
      { id: "sub-1", title: "科目画布", subject: "discrete-math", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, home: true },
      { id: "orphan-1", title: "孤儿画布", subject: "gone", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, home: true },
    ];
    const domains = [{ id: "discrete-math", title: "离散数学" }];
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <DomainsPlanbook domains={domains} /> })} />,
    );
    await screen.findByTitle(titleWithType("自己的"));
    expect(container.querySelector('.bear-side-row[data-key="canvas:own-1"]')).not.toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="canvas:sub-1"]')).toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="canvas:orphan-1"]')).not.toBeNull();
    expect(container.querySelector('.bear-side-row[data-key="subject:discrete-math"]')).not.toBeNull();
  });

  it("科目画布的下一节那一行点学这节在画布上开讲，不进旧上课也不切页", async () => {
    const today = todayKey();
    subjectOutline = {
      subject: { id: "discrete-math", title: "离散数学" },
      courses: [
        {
          slug: "math",
          title: "离散数学",
          book: null,
          lessons: [
            { id: "D9", date: today, plannedDate: today, done: false, content: "Ch5 §5.4：强归纳与良序原理" },
          ],
          overview: null,
          skips: [],
        },
      ],
      concepts: [],
    };
    const current = {
      id: "D9",
      date: today,
      plannedDate: today,
      kind: "new" as const,
      content: "Ch5 §5.4：强归纳与良序原理",
      material: "书",
      doneWhen: "能讲",
      done: false,
    };
    subjectToday = [
      {
        slug: "math",
        title: "离散数学",
        hasSchedule: true,
        archived: false,
        todayLesson: current,
        nextLesson: current,
        defaultLesson: current,
        upcoming: null,
        plannedToday: [],
        overdue: [],
      },
    ];
    const home = makeDoc("画布");
    docs.set("home-1", { ...home, xuegen: { ...home.xuegen, subject: "discrete-math", home: true } });
    listItems = [
      { id: "home-1", title: "画布", subject: "discrete-math", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, home: true },
    ];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const onStudyCourse = vi.fn();
    const base = props();
    const panels = {
      ...base.panels,
      today: { ...base.panels.today, onStudyCourse, agentReady: true },
    };
    const { container } = render(<ShellWithSidebar {...props({ panels })} />);
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(group.textContent).toContain("D9");
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.studyLesson }));
    await waitFor(() =>
      expect(clientMock.data.mock.calls.some((call: unknown[]) =>
        (call[0] as Record<string, unknown>).kind === "canvas.startLesson",
      )).toBe(true),
    );
    expect(onStudyCourse).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(clientMock.send.mock.calls.some((call: unknown[]) =>
        (call[0] as Record<string, unknown>).type === "canvas-teach",
      )).toBe(true),
    );
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
  });

  it("科目清单还没读到时科目画布先不列", async () => {
    listItems = [
      { id: "own-1", title: "自己的", subject: null, type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0 },
      { id: "sub-1", title: "科目画布", subject: "discrete-math", type: "note", created: NOW, updated: NOW, worked: NOW, nodes: 0, home: true },
    ];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle(titleWithType("自己的"));
    expect(container.querySelector('.bear-side-row[data-key="canvas:sub-1"]')).toBeNull();
  });
});

describe("ShellWithSidebar 侧栏和画布顶上算同一节课", () => {
  const TODAY = "2026-12-29";

  function todayLesson(
    id: string,
    date: string,
    over: Partial<CourseTodayLesson> = {},
  ): CourseTodayLesson {
    return {
      id,
      date,
      plannedDate: date,
      kind: "new",
      content: `Ch5 §5.2：${id} 主题`,
      material: "书",
      doneWhen: "能讲",
      done: false,
      ...over,
    };
  }

  function lessonEntry(course: string, lesson: string): CanvasLessonEntry {
    return {
      course,
      lesson,
      topic: `${lesson} 主题`,
      sections: [],
      missing: [],
      at: NOW,
    };
  }

  function setup(options: {
    opened?: string | null;
    learning?: { course: string; lesson: string } | null;
    done?: string[];
    openedExtra?: string | null;
    courseToday?: CourseToday;
  }) {
    const done = new Set(options.done ?? []);
    const lessons = ["D8", "D9", "D10"];
    const outlineLessons = lessons.map((id) => ({
      id,
      date: id === "D8" ? "2026-12-20" : id === "D9" ? "2026-12-23" : "2026-12-25",
      plannedDate: id === "D8" ? "2026-12-20" : id === "D9" ? "2026-12-23" : "2026-12-25",
      done: done.has(id),
      content: `Ch5 §5.2：${id} 主题`,
    }));
    const d8 = todayLesson("D8", "2026-12-20", { done: done.has("D8") });
    const mathToday: CourseToday = options.courseToday ?? {
      slug: "math",
      title: "离散数学",
      hasSchedule: true,
      archived: false,
      todayLesson: null,
      nextLesson: d8,
      defaultLesson: d8,
      upcoming: null,
      plannedToday: [],
      overdue: [],
      doneLessons: lessons.filter((id) => done.has(id)),
    };
    subjectOutline = {
      subject: { id: "discrete-math", title: "离散数学" },
      courses: [
        {
          slug: "math",
          title: "离散数学",
          book: null,
          lessons: outlineLessons,
          overview: null,
          skips: [],
        },
      ],
      concepts: [],
    };
    subjectToday = [mathToday];
    const learning = options.learning ?? null;
    const home = makeDoc("离散画布");
    const lessonsMap: Record<string, CanvasLessonEntry> = {};
    if (learning !== null) {
      lessonsMap[`${learning.course}/${learning.lesson}`] = lessonEntry(learning.course, learning.lesson);
    }
    docs.set("home-1", {
      ...home,
      xuegen: {
        ...home.xuegen,
        subject: "discrete-math",
        home: true,
        ...(learning === null ? {} : { learning: `${learning.course}/${learning.lesson}`, lessons: lessonsMap }),
      },
    });
    const learningRef: CanvasLearningRef | undefined =
      learning === null
        ? undefined
        : { course: learning.course, lesson: learning.lesson, topic: `${learning.lesson} 主题` };
    listItems = [
      {
        id: "home-1",
        title: "离散画布",
        subject: "discrete-math",
        type: "note",
        created: NOW,
        updated: NOW,
        worked: NOW,
        nodes: 0,
        home: true,
        ...(learningRef === undefined ? {} : { learning: learningRef }),
      },
    ];
    const d9File = "today-d9";
    const d10File = "today-d10";
    const sessionLessons: Record<string, string> = {};
    const files: Record<string, string> = {};
    if (options.opened !== null && options.opened !== undefined) {
      sessionLessons[options.opened] = options.opened === "D9" ? d9File : d10File;
      files.math = options.opened === "D9" ? d9File : d10File;
    }
    if (options.openedExtra !== null && options.openedExtra !== undefined) {
      sessionLessons[options.openedExtra] = d10File;
      files.math = d10File;
    }
    const onOpenCourse = vi.fn();
    const onPick = vi.fn();
    const base = props();
    const tabs = {
      items: [
        { key: "control", label: "总控", active: true, busy: false },
        { key: "course:math", label: "离散数学 D8", active: false, busy: false },
      ],
      onPick,
    };
    const panels = {
      ...base.panels,
      today: { ...base.panels.today, courseToday: { math: mathToday }, onStudyCourse: vi.fn(), agentReady: true },
    };
    const sessions = {
      ...base.sessions,
      groups: [],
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
      onOpenCourse,
      ...(Object.keys(files).length === 0 ? {} : { courseFiles: files }),
      ...(Object.keys(sessionLessons).length === 0
        ? {}
        : { courseLessonSessions: { math: { day: TODAY, lessons: sessionLessons } } }),
    };
    const domains: DomainsSink["domains"] = [{ id: "discrete-math", title: "离散数学" }];
    return {
      onOpenCourse,
      onPick,
      shellProps: props({
        tabs,
        panels,
        sessions,
        planbook: <DomainsPlanbook domains={domains} />,
      }),
    };
  }

  function sidebarText(container: HTMLElement, key = "subject:discrete-math"): string {
    const row = container.querySelector(`.bear-side-row[data-key="${key}"] .bear-side-row-main`);
    return row?.getAttribute("title") ?? "";
  }

  function topText(): string {
    return screen.getByRole("group", { name: courseLineStrings.label }).textContent ?? "";
  }

  function lessonId(text: string): string | null {
    return text.match(/D\d+/)?.[0] ?? null;
  }

  beforeEach(() => {
    setTodayOverride(TODAY);
    window.localStorage.removeItem("xuegen.sidebar.collapsed");
  });

  afterEach(() => {
    setTodayOverride(null);
  });

  it("排期最早 D8、今天开过 D9 没学完：侧栏今天 D9，顶上下一节 D9 排在 12-23；D9 学完都回 D8", async () => {
    const first = setup({ opened: "D9", openedExtra: null, learning: null });
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const one = render(<ShellWithSidebar {...first.shellProps} />);
    await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(sidebarText(one.container)).toContain("D9"));
    expect(topText()).toContain(courseLineStrings.next);
    expect(topText()).toContain("D9");
    expect(topText()).toContain("排在 12-23");
    expect(lessonId(sidebarText(one.container))).toBe(lessonId(topText()));
    one.unmount();
    cleanup();

    const done = setup({ opened: "D9", openedExtra: null, learning: null, done: ["D9"] });
    const two = render(<ShellWithSidebar {...done.shellProps} />);
    await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(sidebarText(two.container)).toContain("D8"));
    expect(sidebarText(two.container)).not.toContain("D9");
    expect(topText()).toContain("D8");
    expect(topText()).not.toContain("D9");
    expect(lessonId(sidebarText(two.container))).toBe(lessonId(topText()));
  });

  it("在学 D9：侧栏「在学 D9」、顶上「在学 D9」；点侧栏那行打开画布，onOpenCourse 没被调", async () => {
    const wired = setup({ learning: { course: "math", lesson: "D9" } });
    window.localStorage.removeItem("xuegen.nav.page");
    window.localStorage.removeItem("xuegen.canvas.current");
    const view = render(<ShellWithSidebar {...wired.shellProps} />);
    await waitFor(() => expect(sidebarText(view.container)).toContain("D9"));
    const row = view.container.querySelector(".bear-side-row[data-key='subject:discrete-math'] .bear-side-row-main") as HTMLElement;
    await userEvent.click(row);
    await screen.findByRole("group", { name: courseLineStrings.label });
    expect(view.container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(sidebarText(view.container)).toContain("D9");
    expect(topText()).toContain(courseLineStrings.learning);
    expect(topText()).toContain("D9");
    expect(lessonId(sidebarText(view.container))).toBe(lessonId(topText()));
    expect(wired.onOpenCourse).not.toHaveBeenCalled();
    expect(wired.onPick).not.toHaveBeenCalled();
  });

  it("在学 D9、今天又开过 D10 旧上课：两处都写「在学 D9」", async () => {
    const wired = setup({ learning: { course: "math", lesson: "D9" }, opened: "D10" });
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const view = render(<ShellWithSidebar {...wired.shellProps} />);
    await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(sidebarText(view.container)).toContain("D9"));
    expect(sidebarText(view.container)).not.toContain("D10");
    expect(topText()).toContain(courseLineStrings.learning);
    expect(topText()).toContain("D9");
    expect(topText()).not.toContain("D10");
    expect(lessonId(sidebarText(view.container))).toBe(lessonId(topText()));
  });

  it("在学的那节在课程页打了勾：两处都不再写「在学」", async () => {
    const wired = setup({ learning: { course: "math", lesson: "D9" }, opened: "D9", done: ["D9"] });
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const view = render(<ShellWithSidebar {...wired.shellProps} />);
    await screen.findByRole("group", { name: courseLineStrings.label });
    await waitFor(() => expect(sidebarText(view.container)).toContain("D8"));
    expect(sidebarText(view.container)).not.toContain("D9");
    expect(topText()).not.toContain(courseLineStrings.learning);
    expect(lessonId(sidebarText(view.container))).toBe(lessonId(topText()));
  });

  it("course.today 用脚本真跑：D9 排在 12-23、今天 12-29 学完，只在 doneLessons，两处都回 D8", async () => {
    const root = mkdtempSync(join(tmpdir(), "canvas-course-today-"));
    try {
      mkdirSync(join(root, "wiki", "courses"), { recursive: true });
      const table = [
        "<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki -->",
        "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
        "|---|---|---|---|---|",
        "| D8 | 2026-12-20（周日） | Ch5 §5.2：D8 主题 | 书 | 能讲 |",
        "| D9 | 2026-12-23（周三） | Ch5 §5.2：D9 主题 | 书 | 能讲 |",
        "| D10 | 2026-12-25（周五） | Ch5 §5.2：D10 主题 | 书 | 能讲 |",
        "<!-- xuegen:schedule:end -->",
      ].join("\n");
      writeFileSync(
        join(root, "wiki", "courses", "math.md"),
        `<!-- xuegen:course-state -->\n# 离散数学\n\n## 计划表\n\n${table}\n\n## Learning Record\n\n### 2026-12-29-01（收课：D9）\n\n- 完成：D9\n`,
      );
      const script = resolve(process.cwd(), "../../skills/course/course-today.mjs");
      const output = JSON.parse(
        execFileSync(process.execPath, [script, "--vault", root, "--today", TODAY, "--json"], { encoding: "utf8" }),
      ) as Array<CourseToday>;
      const scriptToday = output.find((item) => item.slug === "math")!;
      expect(scriptToday.doneLessons).toEqual(["D9"]);
      expect(scriptToday.plannedToday.map((item) => item.id)).not.toContain("D9");
      expect(scriptToday.overdue.map((item) => item.id)).not.toContain("D9");
      const wired = setup({
        learning: { course: "math", lesson: "D9" },
        opened: "D9",
        done: ["D9"],
        courseToday: scriptToday,
      });
      window.localStorage.setItem("xuegen.nav.page", "canvas");
      window.localStorage.setItem("xuegen.canvas.current", "home-1");
      const view = render(<ShellWithSidebar {...wired.shellProps} />);
      await screen.findByRole("group", { name: courseLineStrings.label });
      await waitFor(() => expect(sidebarText(view.container)).toContain("D8"));
      expect(sidebarText(view.container)).not.toContain("D9");
      expect(topText()).not.toContain(courseLineStrings.learning);
      expect(topText()).toContain("D8");
      expect(lessonId(sidebarText(view.container))).toBe("D8");
      expect(lessonId(topText())).toBe("D8");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("从画布点学这节走第一条，侧栏那一行变成在学 D9", async () => {
    const wired = setup({ learning: null });
    const home = docs.get("home-1")!;
    docs.set("home-1", {
      ...home,
      nodes: [
        {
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
        },
      ],
    });
    startLessonSections["math/D9"] = [{ material: "m1", section: "s1", label: "§5.2" }];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const view = render(<ShellWithSidebar {...wired.shellProps} />);
    const group = await screen.findByRole("group", { name: courseLineStrings.label });
    expect(sidebarText(view.container)).not.toContain("D9");
    await userEvent.click(within(group).getByRole("button", { name: courseLineStrings.switchLesson }));
    const menu = await screen.findByRole("dialog", { name: courseLineStrings.switchLesson });
    await userEvent.click(within(menu).getByRole("button", { name: /D9/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: courseLineStrings.switchLesson })).toBeNull());
    await userEvent.click(
      within(screen.getByRole("group", { name: courseLineStrings.label })).getByRole("button", {
        name: courseLineStrings.studyLesson,
      }),
    );
    await waitFor(() => expect(sidebarText(view.container)).toContain("D9"));
    expect(topText()).toContain(courseLineStrings.learning);
    expect(topText()).toContain("在写第 1 张");
    expect(wired.onOpenCourse).not.toHaveBeenCalled();
  });

  it("点甲科还在等时点乙科的在学行，走同一条打开路，甲科晚到不把人拉走", async () => {
    const tree = ["D8", "D9"];
    const mathLessons = tree.map((id) => ({
      id,
      date: id === "D8" ? "2026-12-20" : "2026-12-23",
      plannedDate: id === "D8" ? "2026-12-20" : "2026-12-23",
      done: false,
      content: `Ch5 §5.2：${id} 主题`,
    }));
    subjectOutline = {
      subject: { id: "subject-b", title: "乙科" },
      courses: [{ slug: "math", title: "乙科数学", book: null, lessons: mathLessons, overview: null, skips: [] }],
      concepts: [],
    };
    const d8 = todayLesson("D8", "2026-12-20");
    const mathToday: CourseToday = {
      slug: "math",
      title: "乙科数学",
      hasSchedule: true,
      archived: false,
      todayLesson: null,
      nextLesson: d8,
      defaultLesson: d8,
      upcoming: null,
      plannedToday: [],
      overdue: [],
      doneLessons: [],
    };
    subjectToday = [mathToday];
    const bDoc = makeDoc("乙科画布");
    docs.set("b-1", {
      ...bDoc,
      xuegen: {
        ...bDoc.xuegen,
        subject: "subject-b",
        home: true,
        learning: "math/D9",
        lessons: { "math/D9": lessonEntry("math", "D9") },
      },
    });
    listItems = [
      {
        id: "b-1",
        title: "乙科画布",
        subject: "subject-b",
        type: "note",
        created: NOW,
        updated: NOW,
        worked: NOW,
        nodes: 0,
        home: true,
        learning: { course: "math", lesson: "D9", topic: "D9 主题" },
      },
    ];
    const base = props();
    const panels = {
      ...base.panels,
      today: { ...base.panels.today, courseToday: { math: mathToday }, agentReady: true },
    };
    const tabs = {
      items: [
        { key: "control", label: "总控", active: true, busy: false },
        { key: "course:math", label: "乙科数学 D8", active: false, busy: false },
        { key: "course:a-course", label: "甲科课程 A1", active: false, busy: false },
      ],
      onPick: vi.fn(),
    };
    const sessions = {
      ...base.sessions,
      groups: [],
      courses: [
        {
          slug: "math",
          label: "乙科（Math）",
          sub: null,
          topic: null,
          tomorrow: null,
          group: "cycle" as const,
          line: { when: "today" as const, date: TODAY, label: "D8", topic: "D8 主题" },
        },
        {
          slug: "a-course",
          label: "甲科（A）",
          sub: null,
          topic: null,
          tomorrow: null,
          group: "cycle" as const,
          line: { when: "today" as const, date: TODAY, label: "A1", topic: "A1 主题" },
        },
      ],
      onOpenCourse: vi.fn(),
    };
    const domains: DomainsSink["domains"] = [
      { id: "subject-a", title: "甲科" },
      { id: "subject-b", title: "乙科" },
    ];
    let resolveOpen!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveOpen = resolve;
    });
    openSubjectResult = (subject) => (subject === "subject-a" ? pending : Promise.resolve({ ok: false, code: "unknown", error: "no" }));
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "b-1");
    render(
      <ShellWithSidebar {...props({ tabs, panels, sessions, planbook: <DomainsPlanbook domains={domains} /> })} />,
    );
    await screen.findByRole("button", { name: "甲科" });
    const learningRow = await screen.findByTitle(/乙科.*D9/);
    await userEvent.click(screen.getByRole("button", { name: "甲科" }));
    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith(expect.objectContaining({ kind: "canvas.openSubject", subject: "subject-a" })),
    );
    await userEvent.click(learningRow);
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b-1"));
    await act(async () => {
      resolveOpen({ ok: true, data: { canvasId: "a-1", title: "甲科画布", created: true } });
      await pending;
    });
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b-1");
    expect(clientMock.data.mock.calls.some((call: unknown[]) => {
      const request = call[0] as { kind: string; id?: string };
      return request.kind === "canvas.read" && request.id === "a-1";
    })).toBe(false);
  });
});

describe("ShellWithSidebar 画布上的学习栏", () => {
  it("opens on the canvas, keeps the same state across a session page round trip, and leaves the session study panel alone", async () => {
    const key = "math/D9";
    const doc = makeDoc("离散画布");
    docs.set("home-1", {
      ...doc,
      nodes: [
        {
          id: "c1",
          type: "text",
          x: 0,
          y: 0,
          width: 480,
          height: 90,
          text: "## 归纳",
          xuegen: {
            kind: "card",
            card: {
              n: 1,
              total: 1,
              title: "归纳",
              covers: [],
              paragraphs: ["正文"],
              terms: ["归纳法"],
              check: "为什么成立？",
            },
            summary: "小结",
            source: { material: "@lesson", section: key, title: "归纳法" },
            at: NOW,
            lesson: key,
          },
        },
      ],
      xuegen: {
        ...doc.xuegen,
        subject: "discrete-math",
        home: true,
        learning: key,
        lessons: {
          [key]: {
            course: "math",
            lesson: "D9",
            topic: "归纳法",
            sections: [],
            missing: [],
            at: NOW,
            teach: { status: "teaching", plan: [{ title: "第一张" }], cards: ["c1"] },
          },
        },
      },
    });
    listItems = [
      {
        id: "home-1",
        title: "离散画布",
        subject: "discrete-math",
        type: "note",
        created: NOW,
        updated: NOW,
        worked: NOW,
        nodes: 1,
        home: true,
        learning: { course: "math", lesson: "D9", topic: "归纳法" },
      },
    ];
    window.localStorage.setItem("xuegen.nav.page", "canvas");
    window.localStorage.setItem("xuegen.canvas.current", "home-1");
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick: vi.fn(),
    };
    const pin: PinBoard = {
      defs: { title: "今日要点", items: [{ term: "量词顺序", body: "写在前面的先定。" }], messageId: "a1" },
      questions: { items: ["第一题"], messageId: "a2" },
    };
    const domains: DomainsSink["domains"] = [{ id: "discrete-math", title: "离散数学" }];
    const { container } = render(
      <ShellWithSidebar
        {...props({
          tabs: courseTabs,
          control: null,
          sessionTitle: "CTM",
          planbook: <DomainsPlanbook domains={domains} />,
          children: (
            <Thread
              termReader={null}
              header={null}
              older={null}
              messages={[]}
              thinking={false}
              noModels={false}
              modelsReason={null}
              intro={null}
              systemNotes={[]}
              activity={null}
              pin={pin}
              renderMessage={() => null}
            />
          ),
        })}
      />,
    );
    const slot = container.querySelector<HTMLElement>(".bear-study-slot")!;
    await screen.findByText("归纳");
    expect(slot.querySelector(".bear-study")).toBeNull();
    expect(slot.querySelector(".bear-study-show")?.textContent).toBe("学习栏");
    expect(slot.textContent).not.toContain("量词顺序");
    await userEvent.click(slot.querySelector<HTMLButtonElement>(".bear-study-show")!);
    expect(slot.querySelector(".bear-study[data-canvas-study]")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "这节课" }).getAttribute("aria-selected")).toBe("true");

    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-rail [aria-label^="总控"]')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false));
    const sessionSlot = container.querySelector<HTMLElement>(".bear-study-slot")!;
    expect(sessionSlot.querySelector(".bear-study[data-canvas-study]")).toBeNull();
    expect(sessionSlot.querySelector(".bear-study")).not.toBeNull();
    expect(sessionSlot.textContent).toContain("量词顺序");
    expect(screen.getByRole("tab", { name: "今日要点" })).toBeTruthy();

    await userEvent.click(container.querySelector<HTMLButtonElement>('.bear-side-row[data-key="subject:discrete-math"] .bear-side-row-main')!);
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    const canvasSlot = container.querySelector<HTMLElement>(".bear-study-slot")!;
    await waitFor(() => expect(canvasSlot.querySelector(".bear-study[data-canvas-study]")).not.toBeNull());
    expect(screen.getByRole("tab", { name: "这节课" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "检查理解 0 / 1" })).toBeTruthy();
  });
});
