import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasOutline } from "./canvas-outline.js";

afterEach(cleanup);

function cardEntry(n: number, title: string, total?: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: {
      n,
      title,
      covers: [],
      paragraphs: ["正文"],
      terms: [],
      ...(total === undefined ? {} : { total }),
    },
  };
}

const longQuestion = "这个问题非常非常长超过十六个字需要截断显示";
const longNote = "这条笔记也写得非常非常长超过十六个字需要截断显示";

function sampleNodes(): CanvasNodeView[] {
  return [
    { id: "card:1", kind: "card", card: cardEntry(1, "第一节的标题") },
    {
      id: "ask:1:0",
      kind: "ask",
      cardId: "card:1",
      paragraph: 0,
      asks: [{ paragraph: 0, question: longQuestion, answer: "答", error: null, at: "t" }],
    },
    { id: "ask:1:1", kind: "ask", cardId: "card:1", paragraph: 1, asks: [] },
    {
      id: "q:k1",
      kind: "question",
      cardId: "card:1",
      note: { key: "k1", cardN: 1, question: longQuestion, answer: "答", streaming: false },
    },
    {
      id: "note:1",
      kind: "note",
      note: { id: "note:1", parent: "card:1", paragraph: null, quote: null, text: longNote, shape: "box" },
    },
    {
      id: "note:2",
      kind: "note",
      note: { id: "note:2", parent: "card:1", paragraph: null, quote: null, text: "", shape: "box" },
    },
    {
      id: "note:9",
      kind: "note",
      note: { id: "note:9", parent: null, paragraph: null, quote: "引用一句话", text: "", shape: "box" },
    },
  ];
}

function renderOutline(overrides: Partial<Parameters<typeof CanvasOutline>[0]> = {}) {
  const props = {
    nodes: sampleNodes(),
    total: null as number | null,
    selected: null as string | null,
    focusN: null as number | null,
    onGo: vi.fn(),
    onGenerate: vi.fn(),
    writing: false,
    open: true,
    onToggle: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  return { ...render(<CanvasOutline {...props} />), props };
}

describe("CanvasOutline", () => {
  it("列出卡和子节点，问题与笔记截到 16 字", () => {
    const { container } = renderOutline();
    const cards = container.querySelectorAll<HTMLElement>(".bear-canvas-ol-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.querySelector(".n")?.textContent).toBe("1");
    expect(cards[0]?.querySelector(".t")?.textContent).toBe("第一节的标题");
    expect(cards[0]?.getAttribute("data-current")).toBeNull();

    const kids = [...container.querySelectorAll<HTMLElement>(".bear-canvas-ol-kid")];
    expect(kids.map((kid) => kid.textContent)).toEqual([
      `问 ${longQuestion.slice(0, 16)}…`,
      canvasStrings.askPara(2),
      `问 ${longQuestion.slice(0, 16)}…`,
      `笔记 ${longNote.slice(0, 16)}…`,
      `笔记 ${canvasStrings.emptyNote}`,
      `笔记 ${"引用一句话"}`,
    ]);
    expect(container.textContent).toContain(canvasStrings.otherNodes);
  });

  it("点卡调 onGo(card:n)，点子节点调 onGo(子节点 id)，选完都收起", () => {
    const { container, props } = renderOutline();
    fireEvent.click(container.querySelector(".bear-canvas-ol-card")!);
    expect(props.onGo).toHaveBeenCalledWith("card:1");
    expect(props.onClose).toHaveBeenCalledTimes(1);
    const kids = container.querySelectorAll<HTMLElement>(".bear-canvas-ol-kid");
    fireEvent.click(kids[0]!);
    expect(props.onGo).toHaveBeenCalledWith("ask:1:0");
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("focusN 标出当前卡的头几节计数", () => {
    const { container } = renderOutline({ focusN: 1, total: 5 });
    expect(container.querySelector(".bear-canvas-outline header")?.textContent).toContain("1 / 5");
    const card = container.querySelector<HTMLElement>(".bear-canvas-ol-card");
    expect(card?.getAttribute("data-current")).toBe("");
  });

  it("还有没显示的节时显示剩余节数和生成按钮", () => {
    const { props } = renderOutline({ total: 5 });
    expect(screen.getByText(canvasStrings.left(4))).toBeTruthy();
    const button = screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.generate });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(props.onGenerate).toHaveBeenCalledTimes(1);
  });

  it("写作时生成按钮禁用并显示在写", () => {
    renderOutline({ total: 5, writing: true });
    const button = screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.writing });
    expect(button.disabled).toBe(true);
  });

  it("total 为 null 或已写完时不显示剩余节数和生成按钮", () => {
    const first = renderOutline({ total: null });
    expect(screen.queryByText(/还有/)).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.generate })).toBeNull();
    first.unmount();
    renderOutline({ total: 1 });
    expect(screen.queryByRole("button", { name: canvasStrings.generate })).toBeNull();
  });

  it("收起时只剩目录按钮，点它调 onToggle", () => {
    const { container, props } = renderOutline({ open: false });
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
    expect(container.querySelector(".bear-canvas-ol-card")).toBeNull();
    expect(container.querySelector(".bear-canvas-ol-kid")).toBeNull();
    const toggle = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(toggle.className).toContain("bear-canvas-ol-btn");
    expect(toggle.textContent).toBe(`${canvasStrings.outline} 1`);
    fireEvent.click(toggle);
    expect(props.onToggle).toHaveBeenCalledTimes(1);
  });

  it("开着时按 Esc 收起", () => {
    const { props } = renderOutline({ open: true });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("展开时的切换按钮叫收起目录", () => {
    renderOutline({ open: true });
    const toggle = screen.getByRole("button", { name: canvasStrings.hideOutline });
    expect(toggle.textContent).toBe("‹");
    expect(toggle.closest(".bear-canvas-outline")?.hasAttribute("data-open")).toBe(true);
  });

  it("默认是按钮，写目录、节数和总数，aria-label 用展开目录", () => {
    const nodes = [1, 2, 3].map((n) => ({
      id: `card:${n}`,
      kind: "card" as const,
      card: cardEntry(n, `第 ${n} 节`),
    }));
    renderOutline({ open: false, nodes, total: 7 });
    const button = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(button.textContent).toBe(`${canvasStrings.outline} 3 / 7 ›`);
    expect(button.className).toContain("bear-canvas-ol-btn");
    expect(button.closest(".bear-canvas-outline")).toBeNull();
  });

  it("没有 total 时按钮只写目录和节数", () => {
    const nodes = [1, 2, 3].map((n) => ({
      id: `card:${n}`,
      kind: "card" as const,
      card: cardEntry(n, `第 ${n} 节`),
    }));
    renderOutline({ open: false, nodes, total: null });
    const button = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(button.textContent).toBe(`${canvasStrings.outline} 3`);
  });

  it("只有一节、不知道一共几节时按钮写目录 1", () => {
    const nodes = [{ id: "card:1", kind: "card" as const, card: cardEntry(1, "第 1 节") }];
    renderOutline({ open: false, nodes, total: null });
    const button = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(button.textContent).toBe(`${canvasStrings.outline} 1`);
  });

  it("只有一节、标题很长时列表不撑破，点一条会调 onGo 和 onClose", () => {
    const longTitle = "这一节的标题非常非常非常长一直写下去也不能把目录撑破";
    const nodes = [{ id: "card:1", kind: "card" as const, card: cardEntry(1, longTitle) }];
    const onClose = vi.fn();
    const { container, props } = renderOutline({
      open: true,
      nodes,
      total: null,
      onClose,
    });
    expect(container.querySelector(".bear-canvas-outline")?.hasAttribute("data-open")).toBe(true);
    expect(container.querySelector(".bear-canvas-ol-card .t")?.textContent).toBe(longTitle);
    fireEvent.click(container.querySelector(".bear-canvas-ol-card")!);
    expect(props.onGo).toHaveBeenCalledWith("card:1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
