import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LessonCardView } from "@shared/lesson-card.js";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import { articleView, type ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasSelectionTool } from "./canvas-selection-tool.js";
import { AskDisabledContext } from "../../core/lesson-canvas/ask-availability.js";

afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
});

function cardView(n: number): LessonCardView {
  return {
    n,
    title: `第 ${n} 张的标题`,
    covers: [],
    paragraphs: ["第 0 段正文", "第一段文字内容"],
    terms: [],
  };
}

function cardEntry(n: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "a1",
    status: "success",
    card: cardView(n),
  };
}

function checksOf(): CardChecks {
  return {
    get: (n, question) => ({
      n,
      question,
      draft: "",
      answer: null,
      status: "idle",
      feedback: null,
      hints: [],
      hinting: false,
      reported: false,
    }),
    setDraft: vi.fn(),
    submit: vi.fn(),
    hint: vi.fn(),
    skip: vi.fn(),
    takeReport: vi.fn(() => null),
  };
}

function asksOf(): LessonAsks {
  return { notesOf: vi.fn(() => []), ask: vi.fn(), busy: vi.fn(() => false) };
}

function reviewsOf(): Reviews {
  return {
    stateOf: (entry): ReviewState =>
      entry.card.review === undefined
        ? { status: "none" }
        : { status: "done", review: entry.card.review },
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
  };
}

function articleOf(): ArticleState {
  const cards = [cardEntry(1)];
  return {
    view: articleView(cards, 1),
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: checksOf(),
    asks: asksOf(),
    reviews: reviewsOf(),
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

function setup(notes: readonly CanvasNote[] = [], article = articleOf(), disabled = false) {
  const dispatch = vi.fn();
  const onNewNote = vi.fn();
  function Harness() {
    const ref = useRef<HTMLDivElement | null>(null);
    return (
      <AskDisabledContext.Provider value={disabled}>
        <div className="bear-canvas" ref={ref}>
          <div className="bear-node" data-kind="card" data-node="card:1">
            <header className="bear-node-head">卡头文字</header>
            <div className="bear-node-p" data-para="1">
              {article.view?.cards[0]?.card.paragraphs[1] ?? ""}
            </div>
          </div>
          <CanvasSelectionTool
            article={article}
            notes={notes}
            viewportRef={ref}
            dispatch={dispatch}
            onNewNote={onNewNote}
          />
        </div>
      </AskDisabledContext.Provider>
    );
  }
  const view = render(<Harness />);
  const canvas = view.container.querySelector<HTMLElement>(".bear-canvas")!;
  return { ...view, canvas, dispatch, onNewNote, article };
}

function selectText(node: Node, start: number, end: number): void {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function textNodeOf(root: Element): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const node = walker.nextNode();
  if (!(node instanceof Text)) throw new Error("no text node");
  return node;
}

async function fireSelectionMouseUp(canvas: HTMLElement): Promise<void> {
  fireEvent.mouseUp(canvas);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

describe("CanvasSelectionTool", () => {
  it("在学习卡段落里选中文字后出浮条，点新建节点 dispatch add-note", async () => {
    const { canvas, dispatch, onNewNote } = setup();
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    selectText(textNodeOf(para), 0, 3);
    await fireSelectionMouseUp(canvas);
    expect(canvas.querySelector(".bear-float.bear-canvas-float")).not.toBeNull();
    const noteButton = screen.getByRole("button", { name: canvasStrings.selNote });
    expect(screen.getByRole("button", { name: canvasStrings.selAsk })).not.toBeNull();
    fireEvent.click(noteButton);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const action = dispatch.mock.calls[0]![0] as CanvasAction;
    expect(action).toMatchObject({
      type: "add-note",
      at: null,
      note: {
        parent: "card:1",
        paragraph: 1,
        quote: "第一段",
        text: "",
        shape: "box",
      },
    });
    if (action.type !== "add-note") throw new Error("wrong action");
    expect(action.note.id.startsWith("note:")).toBe(true);
    expect(onNewNote).toHaveBeenCalledWith(action.note.id);
    expect(window.getSelection()?.toString()).toBe("");
    expect(screen.queryByRole("button", { name: canvasStrings.selNote })).toBeNull();
  });

  it("引用文本截到 CANVAS_QUOTE_MAX", async () => {
    const notes: CanvasNote[] = [];
    const article = articleOf();
    const long = "引".repeat(700);
    if (article.view === null) throw new Error("no view");
    const entry = article.view.cards[0]!;
    const withLong = {
      ...article,
      view: articleView(
        [
          {
            ...entry,
            card: { ...entry.card, paragraphs: ["第 0 段正文", long] },
          },
        ],
        1,
      ),
    };
    const { canvas, dispatch } = setup(notes, withLong);
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    const textNode = textNodeOf(para);
    selectText(textNode, 0, textNode.length);
    await fireSelectionMouseUp(canvas);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.selNote }));
    const action = dispatch.mock.calls[0]![0] as CanvasAction;
    if (action.type !== "add-note") throw new Error("wrong action");
    expect(action.note.quote).toBe(`${"引".repeat(600)}…`);
  });

  it("点提问这句后输入框原地出现，回车调 asks.ask 带「」前缀", async () => {
    const { canvas, article } = setup();
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    selectText(textNodeOf(para), 0, 3);
    await fireSelectionMouseUp(canvas);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.selAsk }));
    const input = screen.getByPlaceholderText(canvasStrings.selAskPlaceholder);
    expect(screen.queryByRole("button", { name: canvasStrings.selNote })).toBeNull();
    fireEvent.change(input, { target: { value: "为什么" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(article.asks.ask).toHaveBeenCalledWith(
      article.view?.cards[0],
      1,
      "「第一段」为什么",
    );
    expect(screen.queryByPlaceholderText(canvasStrings.selAskPlaceholder)).toBeNull();
  });

  it("空问题回车不发，Esc 收起", async () => {
    const { canvas, article } = setup();
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    selectText(textNodeOf(para), 0, 3);
    await fireSelectionMouseUp(canvas);
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.selAsk }));
    const input = screen.getByPlaceholderText(canvasStrings.selAskPlaceholder);
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(article.asks.ask).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(canvasStrings.selAskPlaceholder)).not.toBeNull();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByPlaceholderText(canvasStrings.selAskPlaceholder)).toBeNull();
  });

  it("问不了时提问这句变灰，点了不出输入框", async () => {
    const { canvas } = setup([], articleOf(), true);
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    selectText(textNodeOf(para), 0, 3);
    await fireSelectionMouseUp(canvas);
    const ask = screen.getByRole<HTMLButtonElement>("button", { name: canvasStrings.selAsk });
    expect(ask.disabled).toBe(true);
    fireEvent.click(ask);
    expect(screen.queryByPlaceholderText(canvasStrings.selAskPlaceholder)).toBeNull();
  });

  it("选区在卡头或空白处不出浮条", async () => {
    const { canvas } = setup();
    const head = canvas.querySelector<HTMLElement>(".bear-node-head")!;
    selectText(textNodeOf(head), 0, 2);
    await fireSelectionMouseUp(canvas);
    expect(screen.queryByRole("button", { name: canvasStrings.selNote })).toBeNull();
    window.getSelection()?.removeAllRanges();
    await fireSelectionMouseUp(canvas);
    expect(screen.queryByRole("button", { name: canvasStrings.selNote })).toBeNull();
  });

  it("点了别处隐藏浮条", async () => {
    const { canvas } = setup();
    const para = canvas.querySelector<HTMLElement>('[data-para="1"]')!;
    selectText(textNodeOf(para), 0, 3);
    await fireSelectionMouseUp(canvas);
    expect(screen.getByRole("button", { name: canvasStrings.selNote })).not.toBeNull();
    window.getSelection()?.removeAllRanges();
    await fireSelectionMouseUp(canvas);
    expect(screen.queryByRole("button", { name: canvasStrings.selNote })).toBeNull();
  });
});
