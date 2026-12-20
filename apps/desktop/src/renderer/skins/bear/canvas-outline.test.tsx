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

  it("点卡调 onGo(card:n)，点子节点调 onGo(子节点 id)", () => {
    const { container, props } = renderOutline();
    fireEvent.click(container.querySelector(".bear-canvas-ol-card")!);
    expect(props.onGo).toHaveBeenCalledWith("card:1");
    const kids = container.querySelectorAll<HTMLElement>(".bear-canvas-ol-kid");
    fireEvent.click(kids[0]!);
    expect(props.onGo).toHaveBeenCalledWith("ask:1:0");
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

  it("收起时只剩标题行，切换按钮调 onToggle", () => {
    const { container, props } = renderOutline({ open: false });
    const nav = container.querySelector<HTMLElement>(".bear-canvas-outline");
    expect(nav?.hasAttribute("data-open")).toBe(false);
    expect(container.querySelector(".bear-canvas-ol-card")).toBeNull();
    expect(container.querySelector(".bear-canvas-ol-kid")).toBeNull();
    expect(nav?.querySelector("header")?.textContent).toContain(canvasStrings.outline);
    const toggle = screen.getByRole("button", { name: canvasStrings.showOutline });
    expect(toggle.textContent).toBe("›");
    fireEvent.click(toggle);
    expect(props.onToggle).toHaveBeenCalledTimes(1);
  });

  it("展开时的切换按钮叫收起目录", () => {
    renderOutline({ open: true });
    const toggle = screen.getByRole("button", { name: canvasStrings.hideOutline });
    expect(toggle.textContent).toBe("‹");
    expect(toggle.closest(".bear-canvas-outline")?.hasAttribute("data-open")).toBe(true);
  });
});
