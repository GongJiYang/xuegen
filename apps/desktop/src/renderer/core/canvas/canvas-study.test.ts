// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasLessonSection,
} from "@shared/canvas-doc.js";
import { LESSON_TARGET } from "@shared/canvas-teach.js";
import type { TermIndex } from "../terms/term-index.js";
import { canvasStudyOf } from "./canvas-study.js";

const NOW = "2026-12-29T09:00:00.000Z";
const KEY = "math/D9";
const OTHER = "math/D10";

const TERM_INDEX: TermIndex = {
  byKey: new Map([
    [
      "归纳法",
      {
        key: "归纳法",
        term: "归纳法",
        en: "induction",
        definition: "用前一项推后一项的证明方法。",
        page: "归纳法",
        path: "/wiki/math/归纳法.md",
        subjectId: "math",
        subjectTitle: "离散数学",
        lesson: null,
        date: null,
      },
    ],
    [
      "closure",
      {
        key: "closure",
        term: "闭包",
        en: "closure",
        definition: "捕捉外层变量。",
        page: "闭包",
        path: "/wiki/pl/闭包.md",
        subjectId: "pl",
        subjectTitle: "编程语言",
        lesson: null,
        date: null,
      },
    ],
  ]),
  keys: ["归纳法", "closure"],
};

function cardNode(
  id: string,
  over: {
    lesson?: string;
    material?: string;
    section?: string;
    n?: number;
    title?: string;
    terms?: string[];
    check?: string;
    tries?: unknown[];
  } = {},
): CanvasDocNode {
  const card: Record<string, unknown> = {
    n: over.n ?? 1,
    total: 3,
    title: over.title ?? `卡${id}`,
    covers: [],
    paragraphs: ["正文"],
    terms: over.terms ?? [],
  };
  if (over.check !== undefined) card.check = over.check;
  return {
    id,
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 90,
    text: `## ${over.title ?? id}`,
    xuegen: {
      kind: "card",
      card,
      summary: "小结",
      source: {
        material: over.material ?? "m1",
        section: over.section ?? "s1",
        title: over.section ?? "s1",
      },
      at: NOW,
      ...(over.lesson === undefined ? {} : { lesson: over.lesson }),
      ...(over.tries === undefined ? {} : { tries: over.tries }),
    },
  };
}

function materialNode(teach: Record<string, unknown> = {}): CanvasDocNode {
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
      sections: [
        { id: "s1", level: 1, title: "§5.1", from: 1, to: 10 },
        { id: "s2", level: 1, title: "§5.2", from: 11, to: 20 },
      ],
      teach,
    },
  };
}

function entry(
  key: string,
  sections: CanvasLessonSection[],
  topic = `${key} 主题`,
  missing: string[] = [],
): CanvasLessonEntry {
  const at = key.indexOf("/");
  return {
    course: key.slice(0, at),
    lesson: key.slice(at + 1),
    topic,
    sections,
    missing,
    at: NOW,
  };
}

function docWith(
  nodes: CanvasDocNode[],
  lessons: Record<string, CanvasLessonEntry>,
  learning = KEY,
): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: "math", now: NOW });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      home: true,
      learning,
      lessons,
    },
  };
}

function setTries(doc: CanvasDoc, cardId: string, tries: unknown[]): CanvasDoc {
  return {
    ...doc,
    nodes: doc.nodes.map((node) =>
      node.id === cardId ? { ...node, xuegen: { ...node.xuegen, tries } } : node,
    ),
  };
}

describe("canvasStudyOf", () => {
  it("lists terms by first appearance, lesson plan rows with taught card ids, and check progress", () => {
    const doc = docWith(
      [
        materialNode({
          s1: {
            status: "done",
            plan: [{ title: "标题一" }, { title: "标题二" }],
            cards: ["c1", "c2"],
          },
          s2: {
            status: "teaching",
            plan: [{ title: "标题三" }, { title: "标题四" }, { title: "标题五" }],
            cards: ["c3"],
          },
        }),
        cardNode("c1", {
          lesson: KEY,
          section: "s1",
          n: 1,
          terms: ["归纳法（induction）", "集合"],
          check: "第一题的题干\n第二行补充",
        }),
        cardNode("c2", {
          lesson: KEY,
          section: "s1",
          n: 2,
          terms: ["归纳法", "集合"],
          check: "第二题",
        }),
        cardNode("c3", {
          lesson: KEY,
          section: "s2",
          n: 1,
          terms: ["闭包（closure）", "良序"],
          check: "第三题",
        }),
      ],
      {
        [KEY]: entry(KEY, [
          { material: "m1", section: "s1", label: "§5.1" },
          { material: "m1", section: "s2", label: "§5.2" },
        ]),
      },
    );
    const initial = canvasStudyOf(doc, KEY, { termIndex: TERM_INDEX });
    expect(initial.terms).toEqual([
      { term: "归纳法", en: "induction", definition: "用前一项推后一项的证明方法。", cardId: "c1" },
      { term: "集合", en: null, definition: null, cardId: "c1" },
      { term: "闭包", en: "closure", definition: "捕捉外层变量。", cardId: "c3" },
      { term: "良序", en: null, definition: null, cardId: "c3" },
    ]);
    expect(initial.blocks).toEqual([
      {
        key: "m1\u0000s1",
        title: "§5.1",
        missing: false,
        items: [
          { title: "标题一", cardId: "c1" },
          { title: "标题二", cardId: "c2" },
        ],
      },
      {
        key: "m1\u0000s2",
        title: "§5.2",
        missing: false,
        items: [
          { title: "标题三", cardId: "c3" },
          { title: "标题四", cardId: null },
          { title: "标题五", cardId: null },
        ],
      },
    ]);
    expect(initial.checks).toEqual([
      { cardId: "c1", question: "第一题的题干", status: "unanswered" },
      { cardId: "c2", question: "第二题", status: "unanswered" },
      { cardId: "c3", question: "第三题", status: "unanswered" },
    ]);
    expect(initial.checksDone).toBe(0);
    expect(initial.checksTotal).toBe(3);

    const graded = setTries(doc, "c2", [
      { answer: "答案", verdict: "right", text: "对。", at: NOW },
    ]);
    const afterRight = canvasStudyOf(graded, KEY, { termIndex: TERM_INDEX });
    expect(afterRight.checks[1]).toEqual({ cardId: "c2", question: "第二题", status: "right" });
    expect(afterRight.checksDone).toBe(1);

    const partial = setTries(doc, "c3", [
      { answer: "答案", verdict: "partial", text: "差一点。", at: NOW },
    ]);
    const afterPartial = canvasStudyOf(partial, KEY, { termIndex: TERM_INDEX });
    expect(afterPartial.checks[2]).toEqual({ cardId: "c3", question: "第三题", status: "retry" });
    expect(afterPartial.checksDone).toBe(1);

    const live = canvasStudyOf(doc, KEY, {
      termIndex: TERM_INDEX,
      verdictOf: (id) => (id === "c1" ? "right" : null),
    });
    expect(live.checks[0]?.status).toBe("right");
    expect(live.checksDone).toBe(1);
  });

  it("switches lessons and ignores cards taught without a lesson tag", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "done", plan: [{ title: "D9 标题" }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "D10 标题" }], cards: ["c2"] },
        }),
        cardNode("c1", { lesson: KEY, section: "s1", n: 1, terms: ["D9 词"], check: "D9 题" }),
        cardNode("c2", { lesson: OTHER, section: "s2", n: 1, terms: ["D10 词"], check: "D10 题" }),
        cardNode("c3", { section: "s1", n: 2, terms: ["直接讲的词"], check: "直接讲的题" }),
      ],
      {
        [KEY]: entry(KEY, [{ material: "m1", section: "s1", label: "§5.1" }]),
        [OTHER]: entry(OTHER, [{ material: "m1", section: "s2", label: "§5.2" }]),
      },
      KEY,
    );
    const d9 = canvasStudyOf(doc, KEY, { termIndex: TERM_INDEX });
    expect(d9.terms.map((item) => item.term)).toEqual(["D9 词"]);
    expect(d9.blocks[0]?.items).toEqual([{ title: "D9 标题", cardId: "c1" }]);
    expect(d9.checks.map((item) => item.cardId)).toEqual(["c1"]);

    const d10 = canvasStudyOf({ ...doc, xuegen: { ...doc.xuegen, learning: OTHER } }, OTHER, {
      termIndex: TERM_INDEX,
    });
    expect(d10.terms.map((item) => item.term)).toEqual(["D10 词"]);
    expect(d10.blocks[0]?.items).toEqual([{ title: "D10 标题", cardId: "c2" }]);
    expect(d10.checks.map((item) => item.cardId)).toEqual(["c2"]);
  });

  it("shows one topic block with no book plan and marks unmatched book sections", () => {
    const noBookKey = "math/D2";
    const noBook = docWith(
      [
        cardNode("n1", {
          lesson: noBookKey,
          material: LESSON_TARGET,
          section: noBookKey,
          n: 1,
          terms: ["队列"],
          check: "首尾怎么接？",
        }),
        cardNode("n2", {
          lesson: noBookKey,
          material: LESSON_TARGET,
          section: noBookKey,
          n: 2,
          terms: ["取余"],
        }),
      ],
      {
        [noBookKey]: {
          ...entry(noBookKey, [], "环形队列"),
          teach: {
            status: "teaching",
            plan: [{ title: "数组怎么首尾相接" }, { title: "长度怎么取余" }, { title: "还没讲的" }],
            cards: ["n1", "n2"],
          },
        },
      },
      noBookKey,
    );
    const view = canvasStudyOf(noBook, noBookKey);
    expect(view.blocks).toEqual([
      {
        key: "lesson",
        title: "环形队列",
        missing: false,
        items: [
          { title: "数组怎么首尾相接", cardId: "n1" },
          { title: "长度怎么取余", cardId: "n2" },
          { title: "还没讲的", cardId: null },
        ],
      },
    ]);

    const partial = docWith(
      [materialNode({ s1: { status: "teaching", plan: [{ title: "对上的一节" }], cards: ["c1"] } }), cardNode("c1", { lesson: KEY, section: "s1", n: 1 })],
      {
        [KEY]: entry(KEY, [{ material: "m1", section: "s1", label: "§5.1" }], "主题", ["§5.3"]),
      },
    );
    expect(canvasStudyOf(partial, KEY).blocks).toEqual([
      { key: "m1\u0000s1", title: "§5.1", missing: false, items: [{ title: "对上的一节", cardId: "c1" }] },
      { key: "missing\u00000\u0000§5.3", title: "§5.3", missing: true, items: [] },
    ]);

    const missingOnly = docWith(
      [materialNode()],
      { [KEY]: entry(KEY, [], "主题", ["§5.3"]) },
    );
    expect(canvasStudyOf(missingOnly, KEY).blocks).toEqual([
      { key: "missing\u00000\u0000§5.3", title: "§5.3", missing: true, items: [] },
    ]);
  });

  it("keeps plan titles with formulas and leaves a section with only its heading before a plan exists", () => {
    const doc = docWith(
      [
        materialNode({
          s1: { status: "teaching", plan: [{ title: "证明 $a^2+b^2=c^2$" }], cards: [] },
          s2: { status: "teaching", plan: [], cards: [] },
        }),
      ],
      { [KEY]: entry(KEY, [{ material: "m1", section: "s1", label: "§5.1" }, { material: "m1", section: "s2", label: "§5.2" }]) },
    );
    const view = canvasStudyOf(doc, KEY);
    expect(view.blocks).toEqual([
      { key: "m1\u0000s1", title: "§5.1", missing: false, items: [{ title: "证明 $a^2+b^2=c^2$", cardId: null }] },
      { key: "m1\u0000s2", title: "§5.2", missing: false, items: [] },
    ]);
  });

  it("does not include a deleted card in the plan rows and stays quiet without a lesson key", () => {
    const doc = docWith(
      [materialNode({ s1: { status: "teaching", plan: [{ title: "标题" }], cards: ["gone"] } })],
      { [KEY]: entry(KEY, [{ material: "m1", section: "s1", label: "§5.1" }]) },
    );
    expect(canvasStudyOf(doc, KEY).blocks[0]?.items).toEqual([{ title: "标题", cardId: null }]);
    expect(canvasStudyOf(doc, null)).toEqual({
      terms: [],
      blocks: [],
      checks: [],
      checksDone: 0,
      checksTotal: 0,
    });
  });
});
