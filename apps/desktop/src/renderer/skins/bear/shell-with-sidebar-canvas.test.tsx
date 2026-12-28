import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { useContext, useEffect, type JSX } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasListItem,
  type CanvasPatch,
  type CanvasTrashEntry,
} from "@shared/canvas-doc.js";
import { buildConceptNode } from "@shared/canvas-concept.js";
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
import type { CourseToday } from "@shared/course-today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { todayKey } from "../../core/today.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { useVaultReloadAll, VaultReloadProvider } from "../../core/board/reload-registry.js";
import { DomainsSinkContext, TilesSinkContext, type DomainsSink } from "./tiles-context.js";

const NOW = "2026-12-22T09:00:00.000Z";
const clientMock = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  subscribe: () => () => undefined,
}));

vi.mock("./subject-page.js", () => ({
  SubjectPage: (props: { subjectId: string }) => <div className="fake-subject-page" data-id={props.subjectId} />,
}));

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
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "subject.outline") return Promise.resolve({ ok: true, data: subjectOutline });
    if (kind === "course.today") return Promise.resolve({ ok: true, data: subjectToday });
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
      listItems = [{ id, title: "", subject: null, created: NOW, updated: NOW, nodes: 0 }, ...listItems];
      return Promise.resolve({ ok: true, data: { id, doc } });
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
    if (kind === "canvas.trash") {
      const id = request.id as string;
      const doc = docs.get(id);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      docs.delete(id);
      const entryId = `${id}${trashSuffix}`;
      trashedDocs.set(entryId, doc);
      const entry = { ...(listItems.find((item) => item.id === id) ?? { id, title: doc.xuegen.title, subject: null, created: NOW, updated: NOW, nodes: 0 }), id: entryId };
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

describe("ShellWithSidebar 画布页", () => {
  it("点 ＋ 新建画布，打开后光标进标题框", async () => {
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.newCanvas }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    const input = await screen.findByPlaceholderText(canvasStrings.titlePlaceholder);
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("课程会话里点画布不切回总控，右侧学习栏隐藏，返回对话回到会话", async () => {
    docs.set("a", makeDoc("画布甲", "甲"));
    listItems = [{ id: "a", title: "画布甲", subject: null, created: NOW, updated: NOW, nodes: 1 }];
    const onPick = vi.fn();
    const courseTabs = {
      items: [
        { key: "control", label: "总控", active: false, busy: false },
        { key: "course:ctm", label: "CTM", active: true, busy: false },
      ],
      onPick,
    };
    const { container } = render(<ShellWithSidebar {...props({ tabs: courseTabs, sessionTitle: "CTM" })} />);
    const row = await screen.findByTitle("画布甲");
    await userEvent.click(row);
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas");
    expect(container.querySelector(".bear-study-slot")?.hasAttribute("hidden")).toBe(true);
    const back = screen.getByRole("button", { name: "返回对话" });
    await userEvent.click(back);
    expect(onPick).not.toHaveBeenCalled();
    expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false);
  });

  it("删整张画布提示已移到回收站可撤销；删当前这张打开下一张", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    docs.set("b", makeDoc("乙", "乙"));
    listItems = [
      { id: "a", title: "甲", subject: null, created: NOW, updated: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, created: NOW, updated: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(await screen.findByTitle("甲"));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await screen.findByDisplayValue("甲");
    const row = screen
      .getAllByTitle("甲")
      .map((element) => element.closest(".bear-side-canvas"))
      .find((element) => element !== null);
    const more = row?.querySelector<HTMLButtonElement>(".bear-side-folder-more");
    if (more === null || more === undefined) throw new Error("no more button");
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moveToTrash }));
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(canvasStrings.trashedCanvas);
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("b");
    await screen.findByDisplayValue("乙");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(listItems.some((item) => item.id === "a")).toBe(true));
  });

  it("回收站计数把画布算进去，回收站页有画布组", async () => {
    docs.set("a", makeDoc("甲"));
    listItems = [{ id: "a", title: "甲", subject: null, created: NOW, updated: NOW, nodes: 0 }];
    trashItems = [{ id: "t1", title: "旧画布", subject: null, created: NOW, updated: NOW, nodes: 0 }];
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
      { id: "a", title: "甲", subject: null, created: NOW, updated: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, created: NOW, updated: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    const row = (await screen.findByTitle("乙")).closest(".bear-side-canvas");
    const more = row?.querySelector<HTMLButtonElement>(".bear-side-folder-more");
    if (more === null || more === undefined) throw new Error("no more button");
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moveToTrash }));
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
      { id: "a", title: "甲", subject: null, created: NOW, updated: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, created: NOW, updated: "2026-12-21T09:00:00.000Z", nodes: 1 },
    ];
    trashSuffix = "-2";
    restoreAs = "a-3";
    window.localStorage.setItem("xuegen.canvas.current", "a");
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(await screen.findByTitle("甲"));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    await screen.findByDisplayValue("甲");
    const row = screen
      .getAllByTitle("甲")
      .map((element) => element.closest(".bear-side-canvas"))
      .find((element) => element !== null);
    const more = row?.querySelector<HTMLButtonElement>(".bear-side-folder-more");
    if (more === null || more === undefined) throw new Error("no more button");
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.moveToTrash }));
    await screen.findByRole("status");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.undo }));
    await waitFor(() => expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a-3"));
    const restoreCall = clientMock.data.mock.calls
      .map((call: Record<string, unknown>[]) => call[0] as Record<string, unknown>)
      .find((request) => request.kind === "canvas.restore");
    expect(restoreCall).toEqual({ kind: "canvas.restore", id: "a-2" });
    await screen.findByDisplayValue("甲");
  });

  it("文件被外面删掉只显示这张画布不在了，不出撤销", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    listItems = [{ id: "a", title: "甲", subject: null, created: NOW, updated: NOW, nodes: 1 }];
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
    await userEvent.click(await screen.findByTitle("甲"));
    await screen.findByDisplayValue("甲");
    listItems = [];
    readErrors.set("a", "找不到画布。");
    await userEvent.click(container.querySelector<HTMLButtonElement>(".reload-all")!);
    expect(await screen.findByText(canvasStrings.missing)).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.undo })).toBeNull();
    expect(container.querySelector(".bear-canvas-toast")).toBeNull();
  });

  it("回收站恢复画布后用返回的新号打开", async () => {
    docs.set("a", makeDoc("甲", "甲"));
    trashItems = [{ id: "a", title: "甲", subject: null, created: NOW, updated: NOW, nodes: 1 }];
    restoreAs = "a-2";
    const { container } = render(<ShellWithSidebar {...props()} />);
    await userEvent.click(screen.getByTitle("回收站"));
    await screen.findByText(canvasStrings.trashNote);
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.trashRestore }));
    await waitFor(() => expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("canvas"));
    expect(window.localStorage.getItem("xuegen.canvas.current")).toBe("a-2");
    await screen.findByDisplayValue("甲");
  });

  it("画布概念卡点「看那节课的对话」跳到会话页并把文件交给 onPick", async () => {
    docs.set("c", makeConceptDoc());
    listItems = [{ id: "c", title: "画布", subject: null, created: NOW, updated: NOW, nodes: 1 }];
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
    await userEvent.click(await screen.findByTitle("画布"));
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
    listItems = [{ id: "c", title: "画布", subject: null, created: NOW, updated: NOW, nodes: 1 }];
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
    await userEvent.click(await screen.findByTitle("画布"));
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
    await waitFor(() => expect(screen.getByTitle("计算理论")).toBeTruthy());
    const planbook = container.querySelector(".fake-planbook");
    expect(planbook).not.toBeNull();
    const keeper = planbook?.closest("[hidden]");
    expect(keeper).not.toBeNull();
    expect(keeper?.getAttribute("aria-hidden")).toBe("true");
    expect(mounts).toBe(1);
    await waitFor(() => expect(screen.getByTitle(navStrings.today).textContent).toContain("2"));
    expect(container.querySelector(".fake-planbook")).toBe(planbook);
    expect(mounts).toBe(1);
  });

  it("科目画布页顶栏写科目名，右上角是「科目资料」进科目页，没有返回对话和上下文；自己建的画布照旧", async () => {
    const home = makeDoc("画布");
    docs.set("home-1", { ...home, xuegen: { ...home.xuegen, subject: "discrete-math", home: true } });
    docs.set("own-1", makeDoc("自己的"));
    listItems = [
      { id: "home-1", title: "画布", subject: "discrete-math", created: NOW, updated: NOW, nodes: 0, home: true },
      { id: "own-1", title: "自己的", subject: null, created: NOW, updated: NOW, nodes: 0 },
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
      { id: "own-1", title: "自己的", subject: null, created: NOW, updated: NOW, nodes: 0 },
      { id: "sub-1", title: "科目画布", subject: "discrete-math", created: NOW, updated: NOW, nodes: 0, home: true },
      { id: "orphan-1", title: "孤儿画布", subject: "gone", created: NOW, updated: NOW, nodes: 0, home: true },
    ];
    const domains = [{ id: "discrete-math", title: "离散数学" }];
    const { container } = render(
      <ShellWithSidebar {...props({ planbook: <DomainsPlanbook domains={domains} /> })} />,
    );
    await screen.findByTitle("自己的");
    expect(container.querySelector('.bear-side-canvas[data-key="own-1"]')).not.toBeNull();
    expect(container.querySelector('.bear-side-canvas[data-key="sub-1"]')).toBeNull();
    expect(container.querySelector('.bear-side-canvas[data-key="orphan-1"]')).not.toBeNull();
    expect(container.querySelector('.bear-side-folder[data-key="subject:discrete-math"]')).not.toBeNull();
  });

  it("科目画布的下一节那一行接到 onStudyCourse，点了切到会话", async () => {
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
      { id: "home-1", title: "画布", subject: "discrete-math", created: NOW, updated: NOW, nodes: 0, home: true },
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
    expect(onStudyCourse).toHaveBeenCalledTimes(1);
    expect(onStudyCourse).toHaveBeenCalledWith("math", "D9");
    await waitFor(() => expect(container.querySelector(".bear-app")?.hasAttribute("data-page")).toBe(false));
  });

  it("科目清单还没读到时科目画布先不列", async () => {
    listItems = [
      { id: "own-1", title: "自己的", subject: null, created: NOW, updated: NOW, nodes: 0 },
      { id: "sub-1", title: "科目画布", subject: "discrete-math", created: NOW, updated: NOW, nodes: 0, home: true },
    ];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await screen.findByTitle("自己的");
    expect(container.querySelector('.bear-side-canvas[data-key="sub-1"]')).toBeNull();
  });
});
