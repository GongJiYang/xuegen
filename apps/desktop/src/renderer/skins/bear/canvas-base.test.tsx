import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasListItem,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { buildConceptNode } from "@shared/canvas-concept.js";
import { buildFoldNode } from "@shared/canvas-fold.js";
import { allCanvasPluginsOff, PLUGINS, type CanvasPluginChoices } from "@shared/plugins.js";
import { pagesLabel } from "@shared/book-pages.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { endArticle } from "../../core/lesson-article/strings.js";
import { setPhase, stateKey } from "../../core/canvas/finish-core.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetFinishStore } from "../../core/canvas/finish-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { resetFoldRecords } from "../../core/canvas/use-fold-record.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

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

const NOW = "2026-12-22T09:00:00.000Z";
const TEACH_NAME = PLUGINS.find((plugin) => plugin.id === "teach")?.name ?? "";
const AI_LABEL = canvasStrings.linkWhyTitle;
const LESSON_PAGES = pagesLabel({ format: "pdf", range: { from: 20, to: 40 } });

let docs: Map<string, CanvasDoc>;
let recordStatusCalls: string[];

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note", shape: "box" },
    ...over,
  };
}

function makeDoc(
  title = "",
  nodes: CanvasDocNode[] = [],
  edges: CanvasDocEdge[] = [],
  over: Partial<CanvasDoc["xuegen"]> = {},
): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject: null, now: NOW });
  return { ...doc, nodes, edges, rest: emptyRest(), xuegen: { ...doc.xuegen, ...over } };
}

function withPlugins(doc: CanvasDoc, plugins: CanvasPluginChoices): CanvasDoc {
  return { ...doc, xuegen: { ...doc.xuegen, plugins } };
}

function materialNode(
  id: string,
  over: Record<string, unknown> = {},
  x = 0,
  y = 0,
): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width: 320,
    height: 240,
    text: "# CTM",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: `资料 ${id}`,
      file: "raw/books/ctm.pdf",
      pages: 40,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "Ch1", from: 1, to: 19 },
        { id: "s2", level: 2, title: "Sec 1.1", from: 3, to: 8 },
        { id: "s3", level: 1, title: "Ch2", from: 20, to: 40 },
      ],
      ...over,
    },
  };
}

function lessonCard(id: string, over: Record<string, unknown> = {}, x = 0, y = 0): CanvasDocNode {
  return node(id, {
    x,
    y,
    width: 480,
    height: 160,
    text: `## ${canvasStrings.note}`,
    xuegen: {
      kind: "card",
      card: {
        n: 1,
        total: 1,
        title: canvasStrings.note,
        paragraphs: ["正文第一句。"],
        check: "为什么？",
        terms: [],
      },
      summary: "小结",
      source: { material: "m1", section: "s3", title: "Ch2" },
      at: NOW,
      ...over,
    },
  });
}

function answerCard(id: string, x = 0, y = 0): CanvasDocNode {
  return node(id, {
    x,
    y,
    width: 340,
    height: 160,
    text: "## 回答",
    xuegen: {
      kind: "answer",
      answer: {
        question: "为什么？",
        title: "回答标题",
        paragraphs: ["回答正文。"],
      },
      summary: "回答小结",
      source: { node: "c1" },
      at: NOW,
    },
  });
}

function conceptCard(id: string, x = 0, y = 0): CanvasDocNode {
  return {
    ...buildConceptNode({
      id,
      x,
      y,
      path: "wiki/knowledge/concepts/demo/010-alpha.md",
      title: "概念一",
      summary: "概念定义。",
      course: "demo",
      chapter: "Ch1",
      section: "§1.1",
      pages: "p.1",
      lesson: null,
      lessonDate: null,
      material: "m1",
      sections: ["s3"],
    }),
  };
}

function foldCard(id: string, lesson: string, x = 0, y = 0): CanvasDocNode {
  return buildFoldNode({
    id,
    lesson,
    topic: "课二",
    open: false,
    at: NOW,
    x,
    y,
  });
}

function setView(id: string): void {
  window.localStorage.setItem(`xuegen.canvas.view.${id}`, JSON.stringify({ x: 0, y: 0, scale: 1 }));
}

function renderPage(id: string, extra: Partial<CanvasPageProps> = {}): ReturnType<typeof render> {
  return render(
    <CanvasPage
      canvasId={id}
      items={[] as CanvasListItem[]}
      create={vi.fn(async () => null)}
      rename={vi.fn(async () => true)}
      onOpen={vi.fn()}
      onMakeCards={vi.fn()}
      agentReady
      {...extra}
    />,
  );
}

async function toggleTeach(): Promise<void> {
  if (screen.queryByRole("switch", { name: TEACH_NAME }) === null) {
    await userEvent.click(screen.getByRole("button", { name: pluginsStrings.button }));
  }
  await userEvent.click(screen.getByRole("switch", { name: TEACH_NAME }));
}

function replySplit(requestId: string, reply: { ok: true } | { ok: false; error: string }): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "material-split-reply", requestId, ...reply });
    }
  });
}

function firstTextNode(root: Node): Text | null {
  if (root.nodeType === Node.TEXT_NODE && (root.textContent ?? "").trim() !== "") {
    return root as Text;
  }
  for (const child of Array.from(root.childNodes)) {
    const found = firstTextNode(child);
    if (found !== null) return found;
  }
  return null;
}

function selectText(root: Element, start = 0, end = 2): string {
  const textNode = firstTextNode(root);
  if (textNode === null) throw new Error("no text node");
  const length = textNode.textContent?.length ?? 0;
  const range = document.createRange();
  range.setStart(textNode, Math.min(start, length));
  range.setEnd(textNode, Math.min(end, length));
  const selection = window.getSelection();
  if (selection === null) throw new Error("no selection");
  selection.removeAllRanges();
  selection.addRange(range);
  return selection.toString().trim();
}

function mockRangeRect(): void {
  const value = {
    left: 120,
    top: 80,
    right: 180,
    bottom: 100,
    width: 60,
    height: 20,
    x: 120,
    y: 80,
    toJSON: () => ({}),
  } as DOMRect;
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => value,
  });
}

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetFindStore();
  resetFinishStore();
  resetReviewStore();
  resetFoldRecords();
  docs = new Map();
  recordStatusCalls = [];
  window.localStorage.clear();
  window.getSelection()?.removeAllRanges();
  mockRangeRect();
  clientMock.pathForFile.mockReset();
  clientMock.pathForFile.mockReturnValue("/tmp/file.pdf");
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: [] });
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
    if (kind === "material.open") {
      return Promise.resolve({ ok: true, data: { file: request.file } });
    }
    if (kind === "material.choices") return Promise.resolve({ ok: true, data: [] });
    if (kind === "wiki.read") {
      return Promise.resolve({ ok: true, data: { title: "概念一", markdown: "# 概念一\n\n定义内容" } });
    }
    if (kind === "subject.outline") {
      return Promise.resolve({
        ok: true,
        data: { subject: { id: "demo", title: "演示" }, courses: [], concepts: [] },
      });
    }
    if (kind === "course.today") return Promise.resolve({ ok: true, data: [] });
    if (kind === "course.recordStatus") {
      recordStatusCalls.push(String(request.record));
      if (request.record === "rec-err") {
        return Promise.resolve({ ok: false, code: "script-failed", error: "读不到" });
      }
      return Promise.resolve({
        ok: true,
        data: {
          exists: true,
          pending: false,
          done: true,
          verified: true,
          left: null,
          summary: { lesson: "D2", state: "done", reached: "到了", left: "没有", next: "继续" },
          text: "正文",
          feedback: null,
        },
      });
    }
    if (kind === "course.feedback") {
      return Promise.resolve({
        ok: true,
        data: {
          slug: request.slug,
          record: request.record,
          amount: request.amount,
          level: request.level,
          changed: true,
          undoable: true,
        },
      });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(4000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(3000);
});

afterEach(() => {
  cleanup();
  resetTeachStore();
  resetFinishStore();
  resetReviewStore();
  resetFoldRecords();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("CanvasPage 空画布在讲课关和开之间换字", () => {
  it("讲课关时只显示新的两行字和三个放资料按钮，不显示原来的三行", async () => {
    docs.set("a", withPlugins(makeDoc("", []), allCanvasPluginsOff()));
    setView("a");
    const { container } = renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyPlainTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyPlainLine)).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromComputer })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.fromShelf })).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.pasteUrl })).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
    expect(screen.queryByText(canvasStrings.emptyLine)).toBeNull();
    expect(screen.queryByText(canvasStrings.emptyDoubleClick)).toBeNull();
    expect(container.querySelector(".bear-canvas-empty-title")?.textContent).toBe(canvasStrings.emptyPlainTitle);
  });

  it("只有讲课开时仍是原来的字，只有讲课关时是新的字", async () => {
    docs.set(
      "a",
      withPlugins(makeDoc("", []), { ...allCanvasPluginsOff(), teach: true }),
    );
    setView("a");
    const on = renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyLine)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyDoubleClick)).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyPlainTitle)).toBeNull();
    on.unmount();

    docs.set(
      "b",
      withPlugins(makeDoc("", []), { course: true, teach: false, ask: true, link: true, find: true }),
    );
    setView("b");
    renderPage("b");
    expect(await screen.findByText(canvasStrings.emptyPlainTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyPlainLine)).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
    expect(screen.queryByText(canvasStrings.emptyDoubleClick)).toBeNull();
  });

  it("同一张画布拨讲课开关，空画布文字跟着换", async () => {
    docs.set("a", withPlugins(makeDoc("", []), allCanvasPluginsOff()));
    setView("a");
    renderPage("a");
    expect(await screen.findByText(canvasStrings.emptyPlainTitle)).toBeTruthy();
    await toggleTeach();
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(true));
    expect(await screen.findByText(canvasStrings.emptyTitle)).toBeTruthy();
    expect(screen.getByText(canvasStrings.emptyDoubleClick)).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyPlainTitle)).toBeNull();
    await toggleTeach();
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(false));
    expect(await screen.findByText(canvasStrings.emptyPlainTitle)).toBeTruthy();
    expect(screen.queryByText(canvasStrings.emptyTitle)).toBeNull();
  });
});

describe("CanvasPage 拆目录时关掉讲课", () => {
  function needsModelDoc(plugins: CanvasPluginChoices = { ...allCanvasPluginsOff(), teach: true }): CanvasDoc {
    return withPlugins(
      makeDoc("", [
        materialNode("m1", {
          status: "needs-model",
          sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
        }),
      ]),
      plugins,
    );
  }

  function splitRequest(): { requestId: string } {
    const request = clientMock.send.mock.calls[0]?.[0] as { type: string; requestId: string } | undefined;
    if (request?.type !== "material-split") throw new Error("no material-split request");
    return request;
  }

  it("正在拆时关掉讲课，回复成功后重新读节点，目录照常出现", async () => {
    docs.set("a", needsModelDoc());
    setView("a");
    renderPage("a");
    await screen.findByText(canvasStrings.materialNoOutline);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialSplit }));
    await waitFor(() => expect(clientMock.send).toHaveBeenCalled());
    const request = splitRequest();
    await toggleTeach();
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(false));
    expect(screen.queryByRole("button", { name: canvasStrings.materialSplit })).toBeNull();
    const current = docs.get("a")!;
    docs.set("a", {
      ...current,
      nodes: current.nodes.map((entry) =>
        entry.id === "m1"
          ? materialNode("m1", {
              status: "ready",
              sections: [
                { id: "s1", level: 1, title: "Ch1", from: 1, to: 20 },
                { id: "s2", level: 1, title: "Ch2", from: 21, to: 40 },
              ],
            })
          : entry,
      ),
    });
    replySplit(request.requestId, { ok: true });
    expect(await screen.findByText("Ch1")).toBeTruthy();
    expect(screen.getByText("Ch2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: canvasStrings.teachSection })).toBeNull();
  });

  it("拆失败时关着看不到原因，再打开能看到", async () => {
    docs.set("a", needsModelDoc());
    setView("a");
    renderPage("a");
    await screen.findByText(canvasStrings.materialNoOutline);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.materialSplit }));
    await waitFor(() => expect(clientMock.send).toHaveBeenCalled());
    const request = splitRequest();
    await toggleTeach();
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(false));
    replySplit(request.requestId, { ok: false, error: "没拆出来：目录不对" });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText("没拆出来：目录不对")).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.materialSplit })).toBeNull();
    await toggleTeach();
    await waitFor(() => expect(docs.get("a")?.xuegen.plugins?.teach).toBe(true));
    expect(await screen.findByText("没拆出来：目录不对")).toBeTruthy();
    expect(screen.getByRole("button", { name: canvasStrings.materialSplit })).toBeTruthy();
  });
});

const CONTROL_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "[role='menuitem']",
  "[role='menuitemcheckbox']",
  "[role='menuitemradio']",
  "[role='option']",
  "[role='switch']",
  "[role='radio']",
  "[role='checkbox']",
  "[role='combobox']",
].join(", ");

const BASE_CONTROLS: ReadonlySet<string> = new Set([
  canvasStrings.titlePlaceholder,
  canvasStrings.addMaterialMenu,
  pluginsStrings.button,
  canvasStrings.zoomOut,
  `${Math.round(100)}%`,
  canvasStrings.zoomIn,
  canvasStrings.tidy,
  canvasStrings.fitAll,
  canvasStrings.view,
  canvasStrings.fromComputer,
  canvasStrings.fromShelf,
  canvasStrings.pasteUrl,
  canvasStrings.notePlaceholder,
  canvasStrings.remove,
  canvasStrings.expandSection("Ch1"),
  canvasStrings.collapseSection("Ch1"),
  canvasStrings.materialOpenOriginal,
  conceptStrings.learned,
  conceptStrings.expand,
  conceptStrings.collapse,
  conceptStrings.openOriginal("p.1", "paper"),
  canvasStrings.teachOpenOriginal(LESSON_PAGES, "paper"),
  canvasStrings.teachGo,
  canvasStrings.linkTagLabel(AI_LABEL),
  AI_LABEL,
  `${findStrings.star}${AI_LABEL}`,
  canvasStrings.linkGo(canvasStrings.note),
  canvasStrings.linkWhyRemove,
  canvasStrings.linkAddLabel,
  canvasStrings.linkEditLabel,
  canvasStrings.linkRemove,
  canvasStrings.selectionNote,
  canvasStrings.foldExpand(0),
  canvasStrings.foldCollapse,
  canvasStrings.foldRecordShow,
  canvasStrings.foldRecordHide,
  canvasStrings.foldRetry,
  canvasStrings.colorNames["1"],
  canvasStrings.colorNames["2"],
  canvasStrings.colorNames["3"],
  canvasStrings.colorNames["4"],
  canvasStrings.colorNames["5"],
  canvasStrings.colorNames["6"],
  canvasStrings.noColor,
  canvasStrings.shapeBox,
  canvasStrings.shapePill,
  canvasStrings.shapeSticky,
]);

function isShown(element: Element): boolean {
  if (element.closest("[hidden], [aria-hidden='true']") !== null) return false;
  let current: Element | null = element;
  while (current !== null) {
    const style = (current as HTMLElement).style;
    if (style !== undefined && (style.display === "none" || style.visibility === "hidden")) {
      return false;
    }
    current = current.parentElement;
  }
  return true;
}

function labelOf(element: Element): string {
  const aria = element.getAttribute("aria-label");
  if (aria !== null && aria.trim() !== "") return aria.trim();
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const placeholder = element.getAttribute("placeholder");
    if (placeholder !== null && placeholder !== "") return placeholder;
    return element.value;
  }
  return (element.textContent ?? "").replace(/\s+/g, " ").trim();
}

function collectControls(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)]
    .filter(isShown)
    .map(labelOf);
}

function isAllowedControl(element: Element, label: string): boolean {
  if (!BASE_CONTROLS.has(label)) return false;
  if (label !== canvasStrings.foldRetry) return true;
  const box = element.closest(".bear-fold-failed");
  return box !== null && (box.textContent ?? "").includes(canvasStrings.foldRecordReadFailed);
}

function assertControlsAllowed(container: HTMLElement, canvasName: string): void {
  const offenders = [...container.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)]
    .filter(isShown)
    .filter((element) => !isAllowedControl(element, labelOf(element)))
    .map(labelOf);
  if (offenders.length > 0) {
    throw new Error(`${canvasName} 出现基础清单外的控件：${offenders.join("、")}`);
  }
}

async function waitSlotsVisible(container: HTMLElement, count: number): Promise<void> {
  await waitFor(() => {
    const slots = [...container.querySelectorAll<HTMLElement>("[data-node-slot]")];
    expect(slots).toHaveLength(count);
    expect(slots.every((slot) => slot.style.visibility !== "hidden")).toBe(true);
  });
}

async function checkCanvasStates(
  container: HTMLElement,
  canvasName: string,
  nodeIds: readonly string[],
  edgeIds: readonly string[],
): Promise<void> {
  assertControlsAllowed(container, canvasName);
  for (const id of nodeIds) {
    const slot = container.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
    if (slot === null) throw new Error(`${canvasName} 找不到卡片 ${id}`);
    const head = slot.querySelector<HTMLElement>(".bear-node-head");
    fireEvent.click(head ?? slot);
    await waitFor(() =>
      expect(slot.querySelector('.bear-node[data-selected]')).not.toBeNull(),
    );
    assertControlsAllowed(container, `${canvasName} · 选中卡片 ${id}`);
  }
  for (const id of edgeIds) {
    const hit = container.querySelector<SVGPathElement>(`.bear-canvas-edge-hit[data-link-id="${id}"]`);
    if (hit === null) throw new Error(`${canvasName} 找不到线 ${id}`);
    fireEvent.click(hit);
    await waitFor(() =>
      expect(container.querySelector(".bear-canvas-edges [data-selected]")).not.toBeNull(),
    );
    assertControlsAllowed(container, `${canvasName} · 选中线 ${id}`);
  }
  const paragraph = container.querySelector<HTMLElement>(".bear-lesson-p");
  if (paragraph === null) throw new Error(`${canvasName} 找不到可选文字`);
  expect(selectText(paragraph, 0, 2)).not.toBe("");
  act(() => {
    document.dispatchEvent(new Event("selectionchange"));
  });
  await waitFor(() => expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull());
  assertControlsAllowed(container, `${canvasName} · 选中文字`);
}

function allKindsDoc(): CanvasDoc {
  const nodes: CanvasDocNode[] = [
    node("n1", { x: 0, y: 0, text: "笔记正文" }),
    materialNode("m1", {}, 500, 0),
    materialNode(
      "m2",
      { sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 10 }], pages: 10 },
      1000,
      0,
    ),
    materialNode(
      "m3",
      {
        status: "needs-model",
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
      },
      1500,
      0,
    ),
    materialNode(
      "m4",
      {
        status: "no-text",
        pages: 316,
        sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 316 }],
      },
      2000,
      0,
    ),
    lessonCard("c1", {}, 500, 500),
    answerCard("a1", 1000, 500),
    conceptCard("k1", 1500, 500),
    foldCard("f1", "demo/D2", 2000, 500),
  ];
  const edges: CanvasDocEdge[] = [
    {
      id: "e-user",
      fromNode: "n1",
      toNode: "a1",
      label: "user-line",
      xuegen: { by: "user" },
    },
    {
      id: "e-ai",
      fromNode: "c1",
      toNode: "n1",
      label: AI_LABEL,
      xuegen: { by: "ai", why: "理由", at: NOW },
    },
    {
      id: "e-flow",
      fromNode: "m1",
      toNode: "n1",
      xuegen: { by: "flow" },
    },
  ];
  const lesson = {
    course: "demo",
    lesson: "D2",
    topic: "课二",
    sections: [],
    missing: [],
    at: NOW,
    finish: { record: "rec-1", at: NOW, undoable: true },
  };
  return withPlugins(
    makeDoc("", nodes, edges, {
      subject: "demo",
      lessons: { "demo/D2": lesson },
    }),
    allCanvasPluginsOff(),
  );
}

function subjectLearningDoc(): CanvasDoc {
  const nodes: CanvasDocNode[] = [
    node("n3", { x: 0, y: 0, text: "科目笔记" }),
    materialNode("m1", {}, 500, 0),
    lessonCard("c3", { lesson: "demo/D1" }, 1000, 0),
    foldCard("f3", "demo/D2", 1500, 0),
    foldCard("f4", "demo/D3", 2000, 0),
  ];
  const edges: CanvasDocEdge[] = [
    {
      id: "e3",
      fromNode: "n3",
      toNode: "c3",
      xuegen: { by: "user" },
    },
  ];
  return withPlugins(
    makeDoc("", nodes, edges, {
      subject: "demo",
      home: true,
      learning: "demo/D1",
      lessons: {
        "demo/D1": {
          course: "demo",
          lesson: "D1",
          topic: "课一",
          sections: [],
          missing: [],
          at: NOW,
        },
        "demo/D2": {
          course: "demo",
          lesson: "D2",
          topic: "课二",
          sections: [],
          missing: [],
          at: NOW,
          finish: { record: "rec-err", at: NOW, undoable: true },
        },
        "demo/D3": {
          course: "demo",
          lesson: "D3",
          topic: "课三",
          sections: [],
          missing: [],
          at: NOW,
          finish: { record: "rec-3", at: NOW, undoable: true },
        },
      },
    }),
    allCanvasPluginsOff(),
  );
}

describe("收起卡跟课程进度开关", () => {
  function foldDoc(plugins: CanvasPluginChoices, record: string): CanvasDoc {
    return withPlugins(
      makeDoc("", [foldCard("f1", "demo/D2", 100, 100)], [], {
        subject: "demo",
        home: true,
        lessons: {
          "demo/D2": {
            course: "demo",
            lesson: "D2",
            topic: "课二",
            sections: [],
            missing: [],
            at: NOW,
            finish: { record, at: NOW, undoable: true },
          },
        },
      }),
      plugins,
    );
  }

  async function foldOf(container: HTMLElement): Promise<HTMLElement> {
    return waitFor(() => {
      const fold = container.querySelector<HTMLElement>('.bear-node[data-kind="fold"]');
      expect(fold).not.toBeNull();
      return fold!;
    });
  }

  it("课程进度关：写好的收起卡没有制卡和反馈，学到哪、还差什么、看学习记录照旧", async () => {
    docs.set("a", foldDoc(allCanvasPluginsOff(), "rec-1"));
    setView("a");
    const { container } = renderPage("a");
    const fold = await foldOf(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
    expect(fold.textContent).toContain(canvasStrings.foldSummaryLabels.reached);
    expect(fold.textContent).toContain("到了");
    expect(fold.textContent).toContain(canvasStrings.foldSummaryLabels.left);
    expect(fold.textContent).toContain("没有");
    expect(within(fold).getByRole("button", { name: canvasStrings.foldRecordShow })).toBeTruthy();
    expect(within(fold).queryByRole("button", { name: canvasStrings.foldMakeCards })).toBeNull();
    expect(within(fold).queryByRole("radiogroup", { name: endArticle.amount })).toBeNull();
    expect(within(fold).queryByRole("radiogroup", { name: endArticle.difficulty })).toBeNull();
  });

  it("课程进度关：写失败的收起卡没有再试一次，有原因那行字", async () => {
    setPhase(stateKey("a", "demo/D2"), "failed", "连不上模型");
    docs.set("a", foldDoc(allCanvasPluginsOff(), "rec-1"));
    setView("a");
    const { container } = renderPage("a");
    const fold = await foldOf(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldWriteFailed("连不上模型")));
    expect(within(fold).queryByRole("button", { name: canvasStrings.foldRetry })).toBeNull();
  });

  it("课程进度关：读失败的收起卡有再试一次，点了重读", async () => {
    docs.set("a", foldDoc(allCanvasPluginsOff(), "rec-err"));
    setView("a");
    const { container } = renderPage("a");
    const fold = await foldOf(container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldRecordReadFailed));
    const button = within(fold).getByRole("button", { name: canvasStrings.foldRetry });
    const before = recordStatusCalls.filter((record) => record === "rec-err").length;
    fireEvent.click(button);
    await waitFor(() =>
      expect(recordStatusCalls.filter((record) => record === "rec-err").length).toBeGreaterThan(before),
    );
  });

  it("课程进度开或只关讲课：制卡、反馈和写失败再试一次照旧", async () => {
    for (const plugins of [{ ...allCanvasPluginsOff(), course: true }, { teach: false }]) {
      docs.set("a", foldDoc(plugins, "rec-1"));
      setView("a");
      const written = renderPage("a");
      const fold = await foldOf(written.container);
      await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldVerified));
      expect(within(fold).getByRole("button", { name: canvasStrings.foldMakeCards })).toBeTruthy();
      expect(within(fold).getByRole("radiogroup", { name: endArticle.amount })).toBeTruthy();
      expect(within(fold).getByRole("radiogroup", { name: endArticle.difficulty })).toBeTruthy();
      written.unmount();
      resetFoldRecords();
    }

    setPhase(stateKey("b", "demo/D2"), "failed", "连不上模型");
    docs.set("b", foldDoc({ ...allCanvasPluginsOff(), course: true }, "rec-1"));
    setView("b");
    const failed = renderPage("b");
    const fold = await foldOf(failed.container);
    await waitFor(() => expect(fold.textContent).toContain(canvasStrings.foldWriteFailed("连不上模型")));
    expect(within(fold).getByRole("button", { name: canvasStrings.foldRetry })).toBeTruthy();
  });
});

describe("画布全关守卫", () => {
  it("全关时每种画布、每张卡、每条线、选文字都只出现基础清单里的控件，不发模型请求", async () => {
    docs.set("empty", withPlugins(makeDoc("", []), allCanvasPluginsOff()));
    setView("empty");
    const empty = renderPage("empty");
    await screen.findByText(canvasStrings.emptyPlainTitle);
    assertControlsAllowed(empty.container, "空画布");
    empty.unmount();

    docs.set("all", allKindsDoc());
    setView("all");
    const all = renderPage("all");
    await waitSlotsVisible(all.container, 9);
    await waitFor(() => expect(all.container.textContent).toContain(canvasStrings.foldVerified));
    await checkCanvasStates(
      all.container,
      "所有 kind 的画布",
      ["n1", "m1", "m2", "m3", "m4", "c1", "a1", "k1", "f1"],
      ["e-user", "e-ai", "e-flow"],
    );
    all.unmount();

    setPhase(stateKey("subject", "demo/D3"), "failed", "写不动");
    docs.set("subject", subjectLearningDoc());
    setView("subject");
    const subject = renderPage("subject");
    await waitSlotsVisible(subject.container, 5);
    await waitFor(() => expect(subject.container.textContent).toContain(canvasStrings.foldRecordReadFailed));
    await waitFor(() =>
      expect(subject.container.textContent).toContain(canvasStrings.foldWriteFailed("写不动")),
    );
    await checkCanvasStates(
      subject.container,
      "科目画布",
      ["n3", "m1", "c3", "f3", "f4"],
      ["e3"],
    );
    subject.unmount();

    expect(clientMock.send).not.toHaveBeenCalled();
  });

  it("讲课打开时同样的收集会抓到清单外的按钮", async () => {
    docs.set(
      "teach-on",
      withPlugins(
        makeDoc("", [
          materialNode(
            "m1",
            {
              status: "needs-model",
              sections: [{ id: "s1", level: 1, title: "整份", from: 1, to: 40 }],
            },
          ),
          lessonCard("c1"),
        ]),
        { ...allCanvasPluginsOff(), teach: true },
      ),
    );
    setView("teach-on");
    const { container } = renderPage("teach-on");
    await waitSlotsVisible(container, 2);
    expect(collectControls(container)).toContain(canvasStrings.materialSplit);
    expect(() => assertControlsAllowed(container, "讲课开")).toThrow(canvasStrings.materialSplit);
  });
});
