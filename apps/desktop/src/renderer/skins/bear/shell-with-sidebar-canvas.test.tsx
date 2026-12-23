import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
import type { ShellProps } from "../contract.js";
import { contextUsageView } from "../../core/chat/context-usage.js";
import { strings } from "../../core/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";

const NOW = "2026-12-22T09:00:00.000Z";
const clientMock = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  subscribe: () => () => undefined,
}));

import { ShellWithSidebar } from "./shell-with-sidebar.js";

let docs: Map<string, CanvasDoc>;
let listItems: CanvasListItem[];
let trashItems: CanvasTrashEntry[];
let nextCreate: number;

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

beforeEach(() => {
  docs = new Map();
  listItems = [];
  trashItems = [];
  nextCreate = 1;
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: listItems });
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.create") {
      const id = `new-${nextCreate}`;
      nextCreate += 1;
      const doc = makeDoc("");
      docs.set(id, doc);
      listItems = [{ id, title: "", subject: null, updated: NOW, nodes: 0 }, ...listItems];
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
      const entry = listItems.find((item) => item.id === id) ?? { id, title: doc.xuegen.title, subject: null, updated: NOW, nodes: 0 };
      listItems = listItems.filter((item) => item.id !== id);
      trashItems = [...trashItems, entry];
      return Promise.resolve({ ok: true, data: { id, file: "" } });
    }
    if (kind === "canvas.trashList") return Promise.resolve({ ok: true, data: trashItems });
    if (kind === "canvas.restore") {
      const id = request.id as string;
      const entry = trashItems.find((item) => item.id === id);
      if (entry === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "回收站里没有这张画布。" });
      trashItems = trashItems.filter((item) => item.id !== id);
      docs.set(id, docs.get(id) ?? makeDoc(entry.title));
      listItems = [entry, ...listItems];
      return Promise.resolve({ ok: true, data: { id, file: "" } });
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
    listItems = [{ id: "a", title: "画布甲", subject: null, updated: NOW, nodes: 1 }];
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
      { id: "a", title: "甲", subject: null, updated: "2026-12-22T09:00:00.000Z", nodes: 1 },
      { id: "b", title: "乙", subject: null, updated: "2026-12-21T09:00:00.000Z", nodes: 1 },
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
    listItems = [{ id: "a", title: "甲", subject: null, updated: NOW, nodes: 0 }];
    trashItems = [{ id: "t1", title: "旧画布", subject: null, updated: NOW, nodes: 0 }];
    const { container } = render(<ShellWithSidebar {...props()} />);
    await waitFor(() => expect(screen.getByTitle("回收站").textContent).toBe("回收站 · 1"));
    await userEvent.click(screen.getByTitle("回收站"));
    expect(await screen.findByText("旧画布")).toBeTruthy();
    expect(screen.getByText(canvasStrings.trashNote)).toBeTruthy();
    expect(container.querySelector(".bear-app")?.getAttribute("data-page")).toBe("trash");
  });
});
