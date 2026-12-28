import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import type { LessonReview } from "@shared/lesson-calls.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import type { ParagraphAsk } from "../../core/lesson-article/use-lesson-asks.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CardChecks } from "../../core/lesson-article/use-card-checks.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import type { Reviews, ReviewState } from "../../core/lesson-article/use-reviews.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { AskNode, CardNode, NodeFrame, NoteNode, QuestionNode } from "./canvas-nodes.js";
import { AskDisabledContext } from "../../core/lesson-canvas/ask-availability.js";

afterEach(cleanup);

function cardOf(n: number, overrides: Partial<ArticleCard["card"]> = {}): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "m1",
    status: "success",
    card: {
      n,
      title: `第 ${n} 张的标题`,
      covers: [],
      paragraphs: ["第一段", "第二段"],
      terms: [],
      ...overrides,
    },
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

function asksOf(notes: ParagraphAsk[] = []): LessonAsks {
  return {
    notesOf: vi.fn(() => notes),
    ask: vi.fn(),
    busy: vi.fn(() => false),
  };
}

function reviewsOf(overrides: Partial<Reviews> = {}): Reviews {
  return {
    stateOf: (entry): ReviewState =>
      entry.card.review === undefined
        ? { status: "none" }
        : { status: "done", review: entry.card.review },
    dismissed: () => false,
    dismiss: vi.fn(),
    fix: vi.fn(),
    fixedCount: () => 0,
    ...overrides,
  };
}

function articleOf(overrides: Partial<ArticleState> = {}): ArticleState {
  return {
    view: null,
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: checksOf(),
    asks: asksOf(),
    reviews: reviewsOf(),
    stack: { panes: [], open: vi.fn(), close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set<string>() },
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
    ...overrides,
  };
}

function review(verdict: LessonReview["verdict"], issues: LessonReview["issues"] = []): LessonReview {
  return { verdict, issues, model: "m", same: false };
}

function canvasNote(overrides: Partial<CanvasNote> = {}): CanvasNote {
  return {
    id: "note:1",
    parent: "card:1",
    paragraph: null,
    quote: null,
    text: "",
    shape: "box",
    ...overrides,
  };
}

describe("NodeFrame", () => {
  it("输出外框属性和头部、内容", () => {
    const { container } = render(
      <NodeFrame id="card:1" kind="card" color="2" shape="pill" selected head={<span>头</span>}>
        <p>内容</p>
      </NodeFrame>,
    );
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.kind).toBe("card");
    expect(node?.dataset.color).toBe("2");
    expect(node?.dataset.shape).toBe("pill");
    expect(node?.dataset.selected).toBe("");
    expect(node?.dataset.node).toBe("card:1");
    const head = container.querySelector<HTMLElement>(".bear-node-head");
    expect(head?.hasAttribute("data-drag")).toBe(true);
    expect(head?.textContent).toBe("头");
    expect(node?.textContent).toContain("内容");
  });
});

describe("CardNode", () => {
  it("头部显示卡号、节、原书页码和对照原书角标", () => {
    const card = cardOf(4, {
      section: "§5.1",
      pages: { from: 264, to: 265 },
      review: review("ok"),
    });
    const { container } = render(<CardNode article={articleOf()} card={card} selected={false} />);
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.kind).toBe("card");
    expect(node?.hasAttribute("data-selected")).toBe(false);
    expect(container.querySelector(".bear-node-head .bear-article-label")?.textContent).toBe("第 4 张 · §5.1");
    expect(container.querySelector(".bear-node-head .bear-article-pages")?.textContent).toBe("原书 pp.264–265");
    expect(container.querySelector(".bear-node-head .bear-article-review")?.textContent).toBe(
      articleStrings.reviewOk,
    );
    expect(container.querySelector(".bear-node-title")?.textContent).toBe("第 4 张的标题");
  });

  it("标题里的公式排成真公式，Markdown 记号原样保留", () => {
    const title = String.raw`求和公式：$1+2+\u22ef+n$ 的完整归纳证明`;
    const { container, unmount } = render(
      <CardNode article={articleOf()} card={cardOf(1, { title })} selected={false} />,
    );
    const heading = container.querySelector(".bear-node-title");
    expect(heading?.querySelector(".katex")).not.toBeNull();
    expect(heading?.textContent).not.toContain("$");
    expect(heading?.textContent).not.toContain("\\u");
    unmount();
    for (const plain of ["1. 用 * 号", "# 开头", ""]) {
      const rendered = render(
        <CardNode article={articleOf()} card={cardOf(1, { title: plain })} selected={false} />,
      );
      expect(rendered.container.querySelector(".bear-node-title")?.textContent).toBe(plain);
      rendered.unmount();
    }
  });

  it("传 color 和 selected 时带对应属性", () => {
    const { container } = render(
      <CardNode article={articleOf()} card={cardOf(1)} selected color="5" />,
    );
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.color).toBe("5");
    expect(node?.dataset.selected).toBe("");
  });

  it("画段落、问按钮，点「问」调 onAsk(i)", () => {
    const card = cardOf(1);
    const onAsk = vi.fn();
    const { container } = render(<CardNode article={articleOf()} card={card} selected={false} onAsk={onAsk} />);
    const paragraphs = container.querySelectorAll<HTMLElement>(".bear-node-p");
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[1]?.dataset.para).toBe("1");
    const ask = paragraphs[1]!.querySelector<HTMLButtonElement>(".bear-node-p-ask");
    expect(ask?.textContent).toBe(articleStrings.askHint);
    fireEvent.click(ask!);
    expect(onAsk).toHaveBeenCalledWith(1);
  });

  it("问按钮和小标记放在段落最后一个容器里，小标记带计数和 aria 并调 onToggleAsk", () => {
    const card = cardOf(1);
    const onAsk = vi.fn();
    const onToggleAsk = vi.fn();
    const { container } = render(
      <CardNode
        article={articleOf()}
        card={card}
        selected={false}
        onAsk={onAsk}
        onToggleAsk={onToggleAsk}
        paragraphAsks={new Map([[1, 1]])}
        expandedParagraph={1}
      />,
    );
    const paragraphs = container.querySelectorAll<HTMLElement>(".bear-node-p");
    const acts = paragraphs[1]?.querySelector<HTMLElement>(".bear-node-p-acts");
    expect(acts).not.toBeNull();
    expect(paragraphs[1]?.lastElementChild).toBe(acts);
    const marker = acts?.querySelector<HTMLButtonElement>(".bear-node-p-mark");
    expect(acts?.firstElementChild).toBe(marker);
    expect(acts?.lastElementChild?.classList.contains("bear-node-p-ask")).toBe(true);
    expect(acts?.querySelector(".bear-node-p-ask")?.textContent).toBe(articleStrings.askHint);
    expect(marker?.textContent).toBe(canvasStrings.asked(1));
    expect(marker?.getAttribute("aria-expanded")).toBe("true");
    expect(marker?.getAttribute("aria-label")).toBe(canvasStrings.askParaCount(1, 1));
    fireEvent.click(marker!);
    expect(onToggleAsk).toHaveBeenCalledWith(1);
    expect(onAsk).not.toHaveBeenCalled();
    expect(paragraphs[0]?.querySelector(".bear-node-p-mark")).toBeNull();
    fireEvent.click(acts!.querySelector<HTMLButtonElement>(".bear-node-p-ask")!);
    expect(onAsk).toHaveBeenCalledWith(1);
  });

  it("问过 12 次也先小标记后「问」", () => {
    const { container } = render(
      <CardNode
        article={articleOf()}
        card={cardOf(1)}
        selected={false}
        paragraphAsks={new Map([[0, 12]])}
      />,
    );
    const acts = container.querySelector<HTMLElement>(".bear-node-p-acts")!;
    expect(acts.firstElementChild?.textContent).toBe(canvasStrings.asked(12));
    expect(acts.firstElementChild?.classList.contains("bear-node-p-mark")).toBe(true);
    expect(acts.lastElementChild?.classList.contains("bear-node-p-ask")).toBe(true);
  });

  it("贴这一节的提问小标记在卡头原书页码后面，点它调 onToggleSection", () => {
    const onToggleSection = vi.fn();
    const card = cardOf(3, { pages: { from: 10, to: 12 } });
    const { container } = render(
      <CardNode
        article={articleOf()}
        card={card}
        selected={false}
        sectionAsks={2}
        sectionExpanded
        onToggleSection={onToggleSection}
      />,
    );
    const head = container.querySelector<HTMLElement>(".bear-node-head")!;
    const children = [...head.children];
    const pagesIndex = children.findIndex((child) => child.classList.contains("bear-article-pages"));
    const markIndex = children.findIndex((child) => child.classList.contains("bear-node-h-mark"));
    expect(markIndex).toBe(pagesIndex + 1);
    const marker = head.querySelector<HTMLButtonElement>(".bear-node-h-mark")!;
    expect(marker.textContent).toBe(canvasStrings.asked(2));
    expect(marker.getAttribute("aria-expanded")).toBe("true");
    expect(marker.getAttribute("aria-label")).toBe(canvasStrings.askSectionCount(3, 2));
    fireEvent.click(marker);
    expect(onToggleSection).toHaveBeenCalledTimes(1);
  });

  it("有历史提问的段落带 data-asked", () => {
    const notes: ParagraphAsk[] = [
      { paragraph: 0, question: "问", answer: "答", error: null, at: "2026-12-20T01:00:00.000Z" },
    ];
    const { container } = render(
      <CardNode article={articleOf({ asks: asksOf(notes) })} card={cardOf(1)} selected={false} />,
    );
    const paragraphs = container.querySelectorAll<HTMLElement>(".bear-node-p");
    expect(paragraphs[0]?.hasAttribute("data-asked")).toBe(true);
    expect(paragraphs[1]?.hasAttribute("data-asked")).toBe(false);
  });

  it("存疑卡显示黄框，没有「下一张」按钮", () => {
    const card = cardOf(1, {
      review: review("doubt", [{ claim: "卡里写的", book: "原书写的", fix: "改成原书" }]),
    });
    const { container } = render(<CardNode article={articleOf()} card={card} selected={false} />);
    expect(container.querySelector(".bear-article-doubt")?.textContent).toContain("原书写的");
    expect(container.textContent).not.toContain("下一张");
    expect(screen.queryByRole("button", { name: articleStrings.next })).toBeNull();
  });
});

describe("AskNode", () => {
  it("头部显示小圆点和第几张、第几段，没问答时有 × 并调 onClose", () => {
    const onClose = vi.fn();
    const { container } = render(
      <AskNode
        article={articleOf()}
        card={cardOf(2)}
        paragraph={1}
        notes={[]}
        selected
        onClose={onClose}
      />,
    );
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.kind).toBe("ask");
    expect(node?.hasAttribute("data-selected")).toBe(true);
    expect(container.querySelector(".bear-node-head .bear-node-dot")).toBeTruthy();
    expect(container.querySelector(".bear-node-head")?.textContent).toContain(
      canvasStrings.askHead(2, 2),
    );
    const close = screen.getByRole("button", { name: canvasStrings.closeAsk });
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(container.querySelector<HTMLTextAreaElement>(".bear-article-ask-input")?.placeholder).toBe(
      articleStrings.askPlaceholder,
    );
  });

  it("问不了时提问按钮变灰，点了不发", () => {
    const card = cardOf(1);
    const asks = asksOf();
    const article = articleOf({ asks });
    const { container } = render(
      <AskDisabledContext.Provider value={true}>
        <AskNode article={article} card={card} paragraph={0} notes={[]} selected={false} onClose={vi.fn()} />
      </AskDisabledContext.Provider>,
    );
    const textarea = container.querySelector<HTMLTextAreaElement>(".bear-article-ask-input")!;
    fireEvent.change(textarea, { target: { value: "问一下" } });
    const button = screen.getByRole<HTMLButtonElement>("button", { name: articleStrings.askSend });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(asks.ask).not.toHaveBeenCalled();
  });

  it("有问答时不显示 ×，显示问答内容", () => {
    const notes: ParagraphAsk[] = [
      { paragraph: 0, question: "为什么", answer: "因为", error: null, at: "2026-12-20T01:00:00.000Z" },
    ];
    const asks = asksOf(notes);
    const card = cardOf(1);
    const { container } = render(
      <AskNode article={articleOf({ asks })} card={card} paragraph={0} notes={notes} selected={false} onClose={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: canvasStrings.closeAsk })).toBeNull();
    expect(container.querySelector(".bear-article-ask-item .q")?.textContent).toBe("为什么");
    expect(container.querySelector(".bear-article-ask-item .a")?.textContent).toContain("因为");
    const textarea = container.querySelector<HTMLTextAreaElement>(".bear-article-ask-input")!;
    expect(textarea.placeholder).toBe(articleStrings.followPlaceholder);
    fireEvent.change(textarea, { target: { value: "接着问一下" } });
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(asks.ask).toHaveBeenCalledWith(card, 0, "接着问一下");
  });
});

describe("QuestionNode", () => {
  it("头部显示问第几张，内容显示问答", () => {
    const note: ArticleNote = {
      key: "k1",
      cardN: 3,
      question: "这个怎么理解？",
      answer: "这样理解。",
      streaming: false,
    };
    const { container } = render(<QuestionNode note={note} cardN={3} selected={false} />);
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.kind).toBe("question");
    expect(container.querySelector(".bear-node-head")?.textContent).toContain(
      canvasStrings.questionHead(3),
    );
    expect(container.querySelector(".bear-article-note-q")?.textContent).toContain("这个怎么理解？");
    expect(container.querySelector(".bear-article-note-a")?.textContent).toContain("这样理解。");
  });
});

describe("NoteNode", () => {
  it("父节点为空显示「节点」，改字调 onText", () => {
    const note = canvasNote({ parent: null, text: "" });
    const onText = vi.fn();
    const { container } = render(
      <NoteNode note={note} selected={false} onText={onText} onRemove={vi.fn()} />,
    );
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.kind).toBe("note");
    expect(node?.dataset.shape).toBe("box");
    expect(container.querySelector(".bear-node-head")?.textContent).toContain(canvasStrings.node);
    const textarea = container.querySelector<HTMLTextAreaElement>(".bear-node-text")!;
    expect(textarea.placeholder).toBe(canvasStrings.notePlaceholder);
    expect(textarea.rows).toBe(1);
    fireEvent.change(textarea, { target: { value: "记一笔" } });
    expect(onText).toHaveBeenCalledWith("记一笔");
  });

  it("传了 label 时小标题用 label（画布页写「笔记」），不传仍按上课画布规则", () => {
    const note = canvasNote({ parent: null });
    const { container, rerender } = render(
      <NoteNode note={note} selected={false} label="笔记" onText={vi.fn()} onRemove={vi.fn()} />,
    );
    expect(container.querySelector(".bear-node-head")?.textContent).toContain("笔记");
    expect(container.querySelector(".bear-node-head")?.textContent).not.toContain("节点");
    rerender(<NoteNode note={note} selected={false} onText={vi.fn()} onRemove={vi.fn()} />);
    expect(container.querySelector(".bear-node-head")?.textContent).toContain("节点");
  });

  it("有父节点显示「笔记」，× 调 onRemove，有 quote 显示引用，带颜色和形状", () => {
    const note = canvasNote({ quote: "原书一句话", text: "笔记", shape: "pill" });
    const onRemove = vi.fn();
    const { container } = render(
      <NoteNode note={note} selected color="4" onText={vi.fn()} onRemove={onRemove} />,
    );
    const node = container.querySelector<HTMLElement>(".bear-node");
    expect(node?.dataset.shape).toBe("pill");
    expect(node?.dataset.color).toBe("4");
    expect(node?.dataset.selected).toBe("");
    expect(container.querySelector(".bear-node-head")?.textContent).toBe("×");
    expect(container.querySelector(".bear-node-head")?.textContent).not.toContain(canvasStrings.note);
    expect(container.querySelector(".bear-node-dot")).toBeNull();
    expect(container.querySelector(".bear-node-quote")?.textContent).toBe("原书一句话");
    const textarea = container.querySelector<HTMLTextAreaElement>(".bear-node-text")!;
    expect(textarea.value).toBe("笔记");
    expect(textarea.getAttribute("wrap")).toBe("off");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.remove }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
