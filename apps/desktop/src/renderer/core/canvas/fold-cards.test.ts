import { describe, expect, it } from "vitest";
import {
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasLessonSection,
} from "@shared/canvas-doc.js";
import { foldCardsPrompt } from "./fold-cards.js";

const NOW = "2026-12-28T09:00:00.000Z";

function materialNode(input: {
  id?: string;
  format?: "pdf" | "epub" | "md";
  pageOffset?: number;
  sections: Array<{ id: string; title: string; from?: number; to?: number }>;
  teach?: Record<string, unknown>;
}): CanvasDocNode {
  const id = input.id ?? "m1";
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 120,
    text: "# 书",
    xuegen: {
      kind: "material",
      format: input.format ?? "pdf",
      title: "书",
      file: "raw/books/b.pdf",
      status: "ready",
      sections: input.sections.map((section) => ({
        level: 1,
        ...section,
      })),
      ...(input.pageOffset === undefined ? {} : { pageOffset: input.pageOffset }),
      ...(input.teach === undefined ? {} : { teach: input.teach }),
    },
  };
}

function cardNode(input: {
  id: string;
  lesson: string;
  n: number;
  title: string;
  material?: string;
  section: string;
  pages?: { from: number; to: number };
}): CanvasDocNode {
  return {
    id: input.id,
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 80,
    text: `## ${input.title}`,
    xuegen: {
      kind: "card",
      lesson: input.lesson,
      card: {
        n: input.n,
        total: 2,
        title: input.title,
        covers: [],
        paragraphs: ["正文"],
        terms: [],
        ...(input.pages === undefined ? {} : { pages: input.pages }),
      },
      summary: "小结",
      source: {
        material: input.material ?? "m1",
        section: input.section,
        title: input.section,
      },
      at: NOW,
    },
  };
}

function docOf(over: {
  entry: CanvasLessonEntry;
  key?: string;
  cards: CanvasDocNode[];
  material?: CanvasDocNode;
}): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "subject-a", now: NOW });
  const key = over.key ?? `${over.entry.course}/${over.entry.lesson}`;
  return {
    ...doc,
    nodes: [...(over.material === undefined ? [] : [over.material]), ...over.cards],
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      home: true,
      learning: key,
      lessons: { [key]: over.entry },
    },
  };
}

function entryOf(over: Partial<CanvasLessonEntry> = {}): CanvasLessonEntry {
  return {
    course: "math",
    lesson: "D10",
    courseTitle: "离散数学",
    topic: "强归纳与良序原理",
    sections: [{ material: "m1", section: "s1", label: "§5.2" }],
    missing: [],
    at: NOW,
    ...over,
  };
}

function baseSections(): CanvasLessonSection[] {
  return [
    { material: "m1", section: "s1", label: "§5.2" },
    { material: "m1", section: "s2", label: "§5.1" },
  ];
}

describe("foldCardsPrompt", () => {
  it("lists two cards, page labels, unfinished sections, record and the cards marker", () => {
    const key = "math/D10";
    const material = materialNode({
      pageOffset: 23,
      sections: [
        { id: "s1", title: "§5.2", from: 281, to: 284 },
        { id: "s2", title: "§5.1", from: 271, to: 280 },
      ],
      teach: { s1: { status: "done", plan: [{ title: "甲" }, { title: "乙" }], cards: ["c1", "c2"] } },
    });
    const cards = [
      cardNode({
        id: "c1",
        lesson: key,
        n: 1,
        title: "数列就是给每个位置配一个数",
        section: "s1",
        pages: { from: 281, to: 282 },
      }),
      cardNode({
        id: "c2",
        lesson: key,
        n: 2,
        title: "求和记号",
        section: "s1",
        pages: { from: 283, to: 284 },
      }),
    ];
    const doc = docOf({
      entry: entryOf({
        sections: baseSections(),
        finish: { record: "2026-12-28-01", at: NOW, undoable: true },
      }),
      material,
      cards,
    });
    const text = foldCardsPrompt(doc, key);
    expect(text).toBe(
      [
        "/skill:wiki-save 按「课程卡」起草 离散数学 D10（强归纳与良序原理）的卡：先从教材这几页列出术语、不变量、因果、易混点，再照清单写卡，不出做题卡，一张只考一样；只在回复里列出，我确认后再写入。",
        "这一节在画布上讲了：",
        "- 第 1 张 · 数列就是给每个位置配一个数（原书 pp.258–259）",
        "- 第 2 张 · 求和记号（原书 pp.260–261）",
        "还没讲完的小节：§5.1（没讲到的不出卡）",
        "学习记录：wiki/courses/math.md 的 2026-12-28-01",
        "⟦xuegen:cards|math|离散数学⟧",
      ].join("\n"),
    );
  });

  it("omits the unfinished line when every section is done", () => {
    const key = "math/D10";
    const material = materialNode({
      pageOffset: 23,
      sections: [{ id: "s1", title: "§5.2", from: 281, to: 284 }],
      teach: { s1: { status: "done", plan: [{ title: "甲" }, { title: "乙" }], cards: ["c1", "c2"] } },
    });
    const doc = docOf({
      entry: entryOf({
        finish: { record: "2026-12-28-02", at: NOW, undoable: true },
      }),
      material,
      cards: [
        cardNode({ id: "c1", lesson: key, n: 1, title: "甲", section: "s1", pages: { from: 281, to: 282 } }),
        cardNode({ id: "c2", lesson: key, n: 2, title: "乙", section: "s1", pages: { from: 283, to: 284 } }),
      ],
    });
    const text = foldCardsPrompt(doc, key);
    expect(text).not.toContain("还没讲完的小节");
  });

  it("uses the no-book wording and omits page labels when the lesson has no book", () => {
    const key = "math/D10";
    const doc = docOf({
      key,
      entry: entryOf({
        sections: [],
        topic: "没有书的一节",
        finish: { record: "2026-12-28-03", at: NOW, undoable: true },
        teach: { status: "done", plan: [{ title: "甲" }, { title: "乙" }], cards: ["c1", "c2"] },
      }),
      cards: [
        cardNode({ id: "c1", lesson: key, n: 1, title: "甲", material: "@lesson", section: key }),
        cardNode({ id: "c2", lesson: key, n: 2, title: "乙", material: "@lesson", section: key }),
      ],
    });
    const text = foldCardsPrompt(doc, key);
    expect(text).toContain("离散数学 D10（没有书的一节）的卡：先从这几张讲解卡列出术语");
    expect(text).not.toContain("教材这几页");
    expect(text).toContain("- 第 1 张 · 甲\n- 第 2 张 · 乙\n");
    expect(text).not.toContain("原书");
    expect(text).not.toContain("PDF");
  });

  it("uses PDF page numbers when the PDF offset is unknown", () => {
    const key = "math/D10";
    const material = materialNode({
      sections: [{ id: "s1", title: "§5.2", from: 281, to: 284 }],
      teach: { s1: { status: "done", plan: [{ title: "甲" }, { title: "乙" }], cards: ["c1", "c2"] } },
    });
    const doc = docOf({
      entry: entryOf({
        sections: [{ material: "m1", section: "s1", label: "§5.2" }],
        finish: { record: "2026-12-28-04", at: NOW, undoable: true },
      }),
      material,
      cards: [
        cardNode({ id: "c1", lesson: key, n: 1, title: "甲", section: "s1", pages: { from: 281, to: 282 } }),
        cardNode({ id: "c2", lesson: key, n: 2, title: "乙", section: "s1", pages: { from: 283, to: 284 } }),
      ],
    });
    const text = foldCardsPrompt(doc, key);
    expect(text).toContain("- 第 1 张 · 甲（PDF pp.281–282）");
    expect(text).toContain("- 第 2 张 · 乙（PDF pp.283–284）");
  });

  it("works with another lesson id format", () => {
    const key = "chem/W3-2";
    const material = materialNode({
      pageOffset: 0,
      sections: [{ id: "s1", title: "滴定", from: 12, to: 14 }],
      teach: { s1: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] } },
    });
    const doc = docOf({
      key,
      entry: {
        course: "chem",
        lesson: "W3-2",
        courseTitle: "化学",
        topic: "滴定",
        sections: [{ material: "m1", section: "s1", label: "§3" }],
        missing: [],
        at: NOW,
        finish: { record: "2026-12-28-05", at: NOW, undoable: true },
      },
      material,
      cards: [cardNode({ id: "c1", lesson: key, n: 1, title: "滴定终点", section: "s1", pages: { from: 12, to: 14 } })],
    });
    const text = foldCardsPrompt(doc, key);
    expect(text).toContain("/skill:wiki-save 按「课程卡」起草 化学 W3-2（滴定）的卡");
    expect(text).toContain("- 第 1 张 · 滴定终点（原书 pp.12–14）");
    expect(text).toContain("学习记录：wiki/courses/chem.md 的 2026-12-28-05");
    expect(text).toContain("⟦xuegen:cards|chem|化学⟧");
  });
});
