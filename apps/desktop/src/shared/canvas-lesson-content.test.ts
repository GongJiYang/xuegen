import { describe, expect, it } from "vitest";
import { buildAnswerNode, parseCardTries } from "./canvas-ask.js";
import {
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasLessonSection,
} from "./canvas-doc.js";
import { LESSON_TARGET, buildTeachCardNode } from "./canvas-teach.js";
import { lessonContentOf } from "./canvas-lesson-content.js";

const NOW = "2026-12-29T09:00:00.000Z";
const KEY = "math/D9";
const OTHER = "math/D10";

function materialNode(sections: CanvasLessonSection[], teach: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "pdf",
      title: "书",
      file: "raw/books/b.pdf",
      status: "ready",
      sections,
      teach,
    },
  };
}

function cardNode(
  id: string,
  over: {
    lesson?: string | null;
    material?: string;
    section?: string;
    n?: number;
    title?: string;
    paragraphs?: string[];
    check?: string;
    tries?: unknown[];
  } = {},
): CanvasDocNode {
  const node = buildTeachCardNode({
    id,
    x: 480,
    y: 0,
    height: 100,
    card: {
      n: over.n ?? 1,
      title: over.title ?? `卡${id}`,
      covers: [],
      paragraphs: over.paragraphs ?? [`正文${id}`],
      ...(over.check !== undefined ? { check: over.check } : {}),
      terms: [],
    },
    summary: "小结",
    source: {
      material: over.material ?? "m1",
      section: over.section ?? "s1",
      title: over.section ?? "s1",
    },
    at: NOW,
    ...(over.lesson === null ? {} : { lesson: over.lesson ?? KEY }),
  });
  if (over.tries === undefined) return node;
  return { ...node, xuegen: { ...node.xuegen, tries: over.tries } };
}

function answerNode(
  id: string,
  askedId: string,
  over: { question?: string; quote?: string; title?: string; paragraphs?: string[] } = {},
): CanvasDocNode {
  return buildAnswerNode({
    id,
    x: 1000,
    y: 0,
    height: 120,
    question: over.question ?? `问${id}`,
    ...(over.quote !== undefined ? { quote: over.quote } : {}),
    title: over.title ?? `答${id}`,
    paragraphs: over.paragraphs ?? [`回答${id}`],
    summary: "小结",
    source: { node: askedId },
    at: NOW,
  });
}

function edge(id: string, fromNode: string, toNode: string, by: CanvasDocEdge["xuegen"]["by"] = "flow"): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

function entry(
  key: string,
  sections: CanvasLessonSection[],
  over: { topic?: string; missing?: string[]; teach?: CanvasLessonEntry["teach"] } = {},
): CanvasLessonEntry {
  const at = key.indexOf("/");
  return {
    course: key.slice(0, at),
    lesson: key.slice(at + 1),
    topic: over.topic ?? `${key} 主题`,
    sections,
    missing: over.missing ?? [],
    at: NOW,
    ...(over.teach === undefined ? {} : { teach: over.teach }),
  };
}

function docWith(
  nodes: CanvasDocNode[],
  lessons: Record<string, CanvasLessonEntry>,
  edges: CanvasDocEdge[] = [],
): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "math", now: NOW });
  return {
    ...doc,
    nodes,
    edges,
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      home: true,
      learning: KEY,
      lessons,
    },
  };
}

const SECTIONS: CanvasLessonSection[] = [
  { material: "m1", section: "s1", label: "§5.1" },
  { material: "m1", section: "s2", label: "§5.2" },
  { material: "m1", section: "s3", label: "§5.3" },
];

describe("lessonContentOf", () => {
  it("orders cards by lesson section order and keeps each card once", () => {
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 2)),
        cardNode("c2", { section: "s2", n: 1, title: "第二小节卡" }),
        cardNode("c1", { section: "s1", n: 1, title: "第一小节卡" }),
      ],
      {
        [KEY]: entry(KEY, SECTIONS.slice(0, 2)),
      },
    );
    const content = lessonContentOf(doc, KEY);
    expect(content.cards.map((item) => item.nodeId)).toEqual(["c1", "c2"]);
    expect(content.nodeIds).toEqual(["c1", "c2"]);
  });

  it("collects asks and follow-up chains under the card in order", () => {
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1"),
        answerNode("a2", "a1", { question: "追问二" }),
        answerNode("a1", "c1", { question: "提问一", quote: "原文一句" }),
        answerNode("a3", "c1", { question: "提问三" }),
      ],
      { [KEY]: entry(KEY, SECTIONS.slice(0, 1)) },
      [
        edge("e1", "c1", "a1"),
        edge("e2", "a1", "a2"),
        edge("e3", "c1", "a3"),
      ],
    );
    const content = lessonContentOf(doc, KEY);
    expect(content.cards[0]?.asks.map((item) => item.answer.question)).toEqual([
      "提问一",
      "追问二",
      "提问三",
    ]);
    expect(content.nodeIds).toEqual(["c1", "a1", "a2", "a3"]);
    expect(content.cards[0]?.asks[1]?.parentId).toBe("a1");
  });

  it("leaves out notes, user or ai links, concepts, and other lesson cards", () => {
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1"),
        {
          id: "n1",
          type: "text",
          x: 0,
          y: 500,
          width: 340,
          height: 80,
          text: "用户的笔记内容",
          xuegen: { kind: "note" },
        },
        {
          id: "k1",
          type: "file",
          x: 0,
          y: 600,
          width: 480,
          height: 260,
          file: "wiki/knowledge/concepts/math/归纳.md",
          xuegen: { kind: "concept", title: "概念卡标题", path: "wiki/knowledge/concepts/math/归纳.md" },
        },
        cardNode("other", { lesson: OTHER, section: "s1", n: 2, title: "另一节卡" }),
        answerNode("au", "c1", { question: "用户连线的问答" }),
        answerNode("aa", "c1", { question: "学根连线的问答" }),
      ],
      {
        [KEY]: entry(KEY, SECTIONS.slice(0, 1)),
        [OTHER]: entry(OTHER, SECTIONS.slice(0, 1)),
      },
      [
        edge("e1", "c1", "n1", "flow"),
        edge("e2", "c1", "k1", "ai"),
        edge("e3", "c1", "au", "user"),
        edge("e4", "c1", "aa", "ai"),
      ],
    );
    const content = lessonContentOf(doc, KEY);
    expect(content.cards.map((item) => item.nodeId)).toEqual(["c1"]);
    expect(content.nodeIds).toEqual(["c1"]);
    expect(content.cards[0]?.asks).toEqual([]);
  });

  it("keeps every valid try and tells whether the lesson has any try", () => {
    const tries = [
      { answer: "第一次答错", verdict: "wrong", text: "再想想条件", at: NOW },
      { answer: "第二次答对", verdict: "right", text: "对", at: NOW },
    ];
    const answeredDoc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1", { check: "想一想", tries })],
      { [KEY]: entry(KEY, SECTIONS.slice(0, 1)) },
    );
    const answered = lessonContentOf(answeredDoc, KEY);
    expect(answered.answered).toBe(true);
    expect(answered.cards[0]?.tries).toEqual(parseCardTries(tries));
    expect(answered.cards[0]?.tries).toHaveLength(2);

    const silentDoc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1", { check: "想一想" })],
      { [KEY]: entry(KEY, SECTIONS.slice(0, 1)) },
    );
    const silent = lessonContentOf(silentDoc, KEY);
    expect(silent.answered).toBe(false);
    expect(silent.cards[0]?.tries).toEqual([]);
  });

  it("lists left sections from the shared section-done rule and keeps missing separate", () => {
    const doc = docWith(
      [
        materialNode(SECTIONS, {
          s1: { status: "done", plan: [{ title: "一" }], cards: ["c1"] },
          s2: { status: "teaching", plan: [{ title: "二" }, { title: "三" }], cards: ["c2"] },
          s3: { status: "teaching", plan: [{ title: "四" }], cards: [] },
        }),
        cardNode("c1", { section: "s1" }),
        cardNode("c2", { section: "s2" }),
      ],
      { [KEY]: entry(KEY, SECTIONS, { missing: ["§5.9"] }) },
    );
    const content = lessonContentOf(doc, KEY);
    expect(content.left).toEqual(["§5.2", "§5.3"]);
    expect(content.missing).toEqual(["§5.9"]);
  });

  it("returns an empty left list when every section is done or a no-book lesson is done", () => {
    const full = docWith(
      [
        materialNode(SECTIONS.slice(0, 2), {
          s1: { status: "done", plan: [{ title: "一" }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "二" }], cards: ["c2"] },
        }),
        cardNode("c1", { section: "s1" }),
        cardNode("c2", { section: "s2" }),
      ],
      { [KEY]: entry(KEY, SECTIONS.slice(0, 2)) },
    );
    expect(lessonContentOf(full, KEY).left).toEqual([]);

    const noBookKey = "physics/W3-2";
    const noBook = docWith(
      [
        cardNode("n1", {
          lesson: noBookKey,
          material: LESSON_TARGET,
          section: noBookKey,
          n: 1,
        }),
      ],
      {
        [noBookKey]: entry(noBookKey, [], {
          topic: "没有书的主题",
          teach: { status: "done", plan: [{ title: "一" }], cards: ["n1"] },
        }),
      },
    );
    expect(lessonContentOf(noBook, noBookKey).left).toEqual([]);
    expect(lessonContentOf(noBook, noBookKey).cards).toHaveLength(1);
  });

  it("returns empty content for a missing lesson or an empty canvas without throwing", () => {
    const empty = emptyCanvasDoc({ title: "空", subject: null, now: NOW });
    expect(lessonContentOf(empty, KEY)).toEqual({
      cards: [],
      nodeIds: [],
      answered: false,
      left: [],
      missing: [],
    });
    const doc = docWith([], {});
    expect(lessonContentOf(doc, "other/W3-2")).toEqual({
      cards: [],
      nodeIds: [],
      answered: false,
      left: [],
      missing: [],
    });
    expect(lessonContentOf(doc, "")).toEqual({
      cards: [],
      nodeIds: [],
      answered: false,
      left: [],
      missing: [],
    });
    const noCards = docWith(
      [materialNode(SECTIONS.slice(0, 1))],
      { [KEY]: entry(KEY, SECTIONS.slice(0, 1)) },
    );
    const noCardsContent = lessonContentOf(noCards, KEY);
    expect(noCardsContent.cards).toEqual([]);
    expect(noCardsContent.nodeIds).toEqual([]);
    expect(noCardsContent.answered).toBe(false);
  });
});
