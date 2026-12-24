import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildConceptNode } from "@shared/canvas-concept.js";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import { VaultReloadProvider, useVaultReloadAll } from "../../core/board/reload-registry.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";

const NOW = "2026-12-22T09:00:00.000Z";
const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  pathForFile: vi.fn(),
  send: vi.fn(),
  subscribe: () => () => undefined,
}));
vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  pathForFile: clientMock.pathForFile,
  send: clientMock.send,
  subscribe: clientMock.subscribe,
}));

const P1 = "wiki/knowledge/concepts/demo/010-alpha.md";
const P2 = "wiki/knowledge/concepts/demo/020-beta.md";

let docs: Map<string, CanvasDoc>;
let wiki: Map<string, string>;
let patchCalls: CanvasPatch[];

function material(): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "书",
      file: "raw/books/book.pdf",
      pages: 100,
      status: "ready",
      sections: [
        { id: "s1", level: 1, title: "§1.1", from: 1, to: 10 },
        { id: "s2", level: 1, title: "§1.2", from: 11, to: 20 },
      ],
    },
  };
}

function concept(id: string, path: string, title: string, over: Record<string, unknown> = {}): CanvasDocNode {
  return buildConceptNode({
    id,
    x: 480,
    y: 0,
    path,
    title,
    summary: title + "定义。",
    course: "demo",
    chapter: "Ch1",
    section: "§1.1",
    pages: "pp.1–2",
    lesson: "D5",
    lessonDate: "2026-12-01",
    ...over,
  });
}

function makeDoc(nodes: CanvasDocNode[]): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, rest: emptyRest() };
}

const groups: SessionGroup[] = [
  {
    date: "2026-12-01",
    label: "12-01",
    rows: [
      { file: "d5.md", time: "10:00", kind: "course", slug: "demo", tag: "演示", title: "D5 课", question: null, count: 1, current: false },
    ],
  },
];

beforeEach(() => {
  resetTeachStore();
  resetAskStore();
  resetGradeStore();
  resetLinkStore();
  resetFindStore();
  docs = new Map();
  wiki = new Map();
  patchCalls = [];
  window.localStorage.clear();
  window.localStorage.setItem("xuegen.canvas.view.c1", JSON.stringify({ x: 0, y: 0, scale: 1 }));
  if (typeof Range !== "undefined" && typeof Range.prototype.getBoundingClientRect !== "function") {
    Range.prototype.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  }
  const materialNode = material();
  const alpha = concept("a", P1, "甲概念", { material: "m1", sections: ["s1"] });
  const beta = concept("b", P2, "乙概念");
  docs.set("c1", makeDoc([materialNode, alpha, beta]));
  wiki.set(
    P1,
    ["# 甲概念", "", "## Definition", "", "甲定义。", "", "## Body", "", "正文 [[knowledge/concepts/demo/020-beta|乙概念]]"].join("\n"),
  );
  wiki.set(P2, ["# 乙概念", "", "## Definition", "", "乙定义。"].join("\n"));
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.list") return Promise.resolve({ ok: true, data: [] });
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      return Promise.resolve(doc === undefined ? { ok: false, code: "invalid-request", error: "找不到画布。" } : { ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const patch = request.patch as CanvasPatch;
      patchCalls.push(patch);
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const result = applyCanvasPatch(current, patch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "wiki.read") {
      const path = request.path as string;
      const markdown = wiki.get(path);
      return Promise.resolve(
        markdown === undefined
          ? { ok: false, code: "invalid-request", error: "这一页不在了。" }
          : { ok: true, data: { path, title: markdown.split("\n")[0]?.slice(2) ?? "", markdown } },
      );
    }
    if (kind === "canvas.trashList") return Promise.resolve({ ok: true, data: [] });
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(480);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    const node = this.matches(".bear-node") ? this : this.querySelector<HTMLElement>(".bear-node");
    const kind = node?.getAttribute("data-kind");
    if (kind === "concept") return node?.hasAttribute("data-open") ? 600 : 260;
    if (kind === "material") return 240;
    return 200;
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function renderPage(extra: Partial<CanvasPageProps> = {}) {
  const onOpenSession = vi.fn();
  const props: CanvasPageProps = {
    canvasId: "c1",
    items: [],
    create: vi.fn(async () => null),
    rename: vi.fn(async () => true),
    onOpen: vi.fn(),
    sessionGroups: groups,
    onOpenSession,
    ...extra,
  };
  const rendered = render(<CanvasPage {...props} />);
  return { ...rendered, onOpenSession };
}

describe("CanvasPage concept cards", () => {
  it("renders concept cards, marks material section 学过, and jumps/selects the card", async () => {
    const { container } = renderPage();
    expect(await screen.findByText("甲概念")).toBeTruthy();
    expect(await screen.findByText("甲定义。")).toBeTruthy();
    const row = screen.getByText("§1.1").closest(".bear-mat-sec")!;
    expect(row.textContent).toContain(conceptStrings.learned);
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.learned }));
    await waitFor(() =>
      expect(container.querySelector('.bear-node[data-node="a"]')?.hasAttribute("data-selected")).toBe(true),
    );
  });

  it("shows related concepts in the selected card toolbar before 找资料 and moves to one", async () => {
    const { container } = renderPage();
    await screen.findByText("甲概念");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node-head')!);
    const related = await screen.findByRole("button", { name: conceptStrings.related(1) });
    const tool = container.querySelector(".bear-canvas-node-tool")!;
    expect(tool.contains(related)).toBe(true);
    expect(container.querySelector(".bear-canvas-ask")?.contains(related)).toBe(false);
    const find = within(tool as HTMLElement).getByRole("button", { name: "找资料" });
    expect(related.compareDocumentPosition(find) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(related);
    const menu = container.querySelector(".bear-menu");
    expect(menu).not.toBeNull();
    expect(tool.contains(menu)).toBe(true);
    fireEvent.click(await screen.findByRole("menuitem", { name: "乙概念" }));
    await waitFor(() =>
      expect(container.querySelector('.bear-node[data-node="b"]')?.hasAttribute("data-selected")).toBe(true),
    );
  });

  it("keeps the canvas file unchanged after opening, far/near, and a vault page change", async () => {
    const before = JSON.stringify(docs.get("c1"));
    function Reloader() {
      const reload = useVaultReloadAll();
      return (
        <button type="button" className="reload-vault" onClick={() => reload()}>
          reload
        </button>
      );
    }
    const { container } = render(
      <VaultReloadProvider>
        <CanvasPage
          canvasId="c1"
          items={[]}
          create={vi.fn(async () => null)}
          rename={vi.fn(async () => true)}
          onOpen={vi.fn()}
          sessionGroups={groups}
          onOpenSession={vi.fn()}
        />
        <Reloader />
      </VaultReloadProvider>,
    );
    await screen.findByText("甲概念");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    for (let index = 0; index < 6; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: canvasStrings.zoomOut }));
    }
    await waitFor(() => expect(container.querySelector(".bear-canvas")?.hasAttribute("data-far")).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    wiki.set(
      P1,
      ["# 甲概念", "", "## Definition", "", "甲定义改了。", "", "## Body", "", "正文改了"].join("\n"),
    );
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".reload-vault")?.click();
      await Promise.resolve();
    });
    expect(await screen.findByText("甲定义改了。")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(patchCalls).toHaveLength(0);
    expect(JSON.stringify(docs.get("c1"))).toBe(before);
  });

  it("expand and collapse five times restores every card position", async () => {
    class ManualResizeObserver {
      static instances: ManualResizeObserver[] = [];
      private readonly targets = new Set<Element>();
      constructor(private readonly callback: ResizeObserverCallback) {
        ManualResizeObserver.instances.push(this);
      }
      observe(target: Element): void {
        this.targets.add(target);
      }
      unobserve(target: Element): void {
        this.targets.delete(target);
      }
      disconnect(): void {
        this.targets.clear();
      }
      takeRecords(): ResizeObserverEntry[] {
        return [];
      }
      trigger(target: Element): void {
        if (!this.targets.has(target)) return;
        this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal("ResizeObserver", ManualResizeObserver);
    docs.set("c1", makeDoc([concept("a", P1, "甲概念"), concept("b", P2, "乙概念", { x: 480, y: 308 })]));
    const before = JSON.stringify(docs.get("c1"));
    const { container } = renderPage();
    await screen.findByText("甲概念");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a"]')!;
    const slotB = container.querySelector<HTMLElement>('[data-node-slot="b"]')!;
    expect(slotB.style.top).toBe("308px");
    for (let toggle = 0; toggle < 5; toggle += 1) {
      const button = slot.querySelector<HTMLButtonElement>(".bear-concept-foot button")!;
      fireEvent.click(button);
      await waitFor(() => expect(slot.querySelector(".bear-node")?.hasAttribute("data-open")).toBe(true));
      act(() => {
        for (const observer of ManualResizeObserver.instances) observer.trigger(slot);
      });
      await waitFor(() => expect(slotB.style.top).toBe("648px"));
      fireEvent.click(slot.querySelector<HTMLButtonElement>(".bear-concept-foot button")!);
      await waitFor(() => expect(slotB.style.top).toBe("308px"));
    }
    const finalDoc = docs.get("c1")!;
    const initialDoc = JSON.parse(before) as CanvasDoc;
    expect(finalDoc.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, height: node.height }))).toEqual(
      initialDoc.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, height: node.height })),
    );
  });

  it("opens the lesson conversation through onOpenSession and shows original book link", async () => {
    const { container, onOpenSession } = renderPage();
    await screen.findByText("甲概念");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a"]')!;
    fireEvent.click(slot.querySelector<HTMLButtonElement>(".bear-concept-foot button:nth-of-type(3)")!);
    expect(onOpenSession).toHaveBeenCalledWith("d5.md");
    expect(slot.querySelector<HTMLButtonElement>(".bear-concept-foot button:nth-of-type(2)")?.textContent).toBe("看原书 p.1–2");
  });

  it("deletes only the card with concept toast and undo", async () => {
    const { container } = renderPage();
    await screen.findByText("甲概念");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node-head')!);
    fireEvent.keyDown(container.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain(conceptStrings.removedToast);
    expect(docs.get("c1")?.nodes.some((node) => node.id === "a")).toBe(false);
    expect(wiki.has(P1)).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "撤销" }));
    await waitFor(() => expect(docs.get("c1")?.nodes.some((node) => node.id === "a")).toBe(true));
  });

  it("selects text in expanded body and offers 问这句 / 记成笔记", async () => {
    const { container } = renderPage();
    await screen.findByText("甲概念");
    const slot = container.querySelector<HTMLElement>('[data-node-slot="a"]')!;
    fireEvent.click(slot.querySelector<HTMLButtonElement>(".bear-concept-foot button")!);
    await waitFor(() => expect(slot.querySelector(".bear-concept-body")?.textContent).toContain("正文"));
    const body = slot.querySelector<HTMLElement>(".bear-concept-body")!;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode() as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 2);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.mouseUp(container.querySelector<HTMLElement>(".bear-canvas")!);
    expect(await screen.findByRole("button", { name: "问这句" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "记成笔记" })).toBeTruthy();
  });

  it("fits all when fitAllRequest is given", async () => {
    const { container } = renderPage({ fitAllRequest: { id: "c1", nonce: 1 } });
    await screen.findByText("甲概念");
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("xuegen.canvas.view.c1") ?? "null") as { scale: number };
      expect(saved.scale).toBeLessThanOrEqual(1);
      expect(container.querySelector(".bear-canvas")).toBeTruthy();
    });
  });

  it("finds the lesson conversation by date and hides the link when that date has no session", async () => {
    const realGroups: SessionGroup[] = [
      {
        date: "2026-11-14",
        label: "11-14",
        rows: [
          { file: "2026-11-14-01.jsonl", time: "10:00", kind: "course", slug: "demo", tag: "演示", title: "D2 集合", question: null, count: 1, current: false },
        ],
      },
    ];
    wiki.set(P1, ["# D1 概念", "", "## Definition", "", "D1 定义。"].join("\n"));
    wiki.set(P2, ["# D2 概念", "", "## Definition", "", "D2 定义。"].join("\n"));
    docs.set("c1", makeDoc([
      concept("d1", P1, "D1 概念", { lesson: "D1", lessonDate: "2026-11-12" }),
      concept("d2", P2, "D2 概念", { lesson: "D2", lessonDate: "2026-11-14" }),
    ]));
    const { container, onOpenSession } = renderPage({ sessionGroups: realGroups });
    await screen.findByText("D1 概念");
    await screen.findByText("D2 概念");
    const d1 = container.querySelector<HTMLElement>('[data-node-slot="d1"]')!;
    const d2 = container.querySelector<HTMLElement>('[data-node-slot="d2"]')!;
    expect(within(d1).queryByRole("button", { name: conceptStrings.openLessonSession })).toBeNull();
    fireEvent.click(within(d2).getByRole("button", { name: conceptStrings.openLessonSession }));
    expect(onOpenSession).toHaveBeenCalledWith("2026-11-14-01.jsonl");
  });

  it("Esc closes the related menu without deselecting the card; a second Esc deselects", async () => {
    const { container } = renderPage();
    await screen.findByText("甲概念");
    fireEvent.click(container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node-head')!);
    const trigger = await screen.findByRole("button", { name: conceptStrings.related(1) });
    fireEvent.click(trigger);
    const menu = container.querySelector<HTMLElement>(".bear-menu")!;
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(container.querySelector(".bear-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(container.querySelector('.bear-node[data-node="a"]')?.hasAttribute("data-selected")).toBe(true);
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(container.querySelector('.bear-node[data-node="a"]')?.hasAttribute("data-selected")).toBe(false);
  });

  it("clears the double-click selection when zooming concept, lesson, answer and material cards", async () => {
    const lesson: CanvasDocNode = {
      id: "c1",
      type: "text",
      x: 480,
      y: 300,
      width: 480,
      height: 200,
      text: "## 讲解卡",
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title: "讲解卡", paragraphs: ["讲解正文。"], terms: [] },
        summary: "讲解小结",
        source: { material: "m1", section: "s1", title: "§1.1" },
        at: NOW,
      },
    };
    const answer: CanvasDocNode = {
      id: "ans",
      type: "text",
      x: 1000,
      y: 300,
      width: 340,
      height: 200,
      text: "## 回答卡",
      xuegen: {
        kind: "answer",
        answer: { question: "为什么？", title: "回答卡", paragraphs: ["回答正文。"] },
        summary: "回答小结",
        source: { node: "c1" },
        at: NOW,
      },
    };
    docs.set("c1", makeDoc([material(), concept("a", P1, "甲概念"), lesson, answer]));
    const { container } = renderPage();
    await screen.findByText("甲概念");
    const selectWithin = (root: Element): void => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const textNode = walker.nextNode() as Text;
      const range = document.createRange();
      range.setStart(textNode, 0);
      range.setEnd(textNode, Math.min(2, textNode.textContent?.length ?? 0));
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    };
    for (const id of ["m1", "a", "c1", "ans"]) {
      const node = container.querySelector<HTMLElement>(`[data-node-slot="${id}"] .bear-node`)!;
      selectWithin(node);
      expect(window.getSelection()?.toString()).not.toBe("");
      fireEvent.doubleClick(node, { clientX: 100, clientY: 100 });
      expect(window.getSelection()?.toString()).toBe("");
    }
  });

  it("keeps drag and triple-click selections on a card", async () => {
    docs.set("c1", makeDoc([concept("a", P1, "甲概念")]));
    const { container } = renderPage();
    await screen.findByText("甲定义。");
    const node = container.querySelector<HTMLElement>('[data-node-slot="a"] .bear-node')!;
    const selectWithin = (): void => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const textNode = walker.nextNode() as Text;
      const range = document.createRange();
      range.setStart(textNode, 0);
      range.setEnd(textNode, Math.min(2, textNode.textContent?.length ?? 0));
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    };
    selectWithin();
    fireEvent.pointerDown(node, { button: 0, pointerId: 11, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(node, { pointerId: 11, clientX: 60, clientY: 10 });
    fireEvent.pointerUp(node, { pointerId: 11, clientX: 60, clientY: 10 });
    expect(window.getSelection()?.toString()).not.toBe("");
    fireEvent.doubleClick(node, { clientX: 10, clientY: 10 });
    expect(window.getSelection()?.toString()).toBe("");
    selectWithin();
    fireEvent.click(node, { detail: 3 });
    fireEvent.mouseUp(node, { detail: 3 });
    expect(window.getSelection()?.toString()).not.toBe("");
  });
});
