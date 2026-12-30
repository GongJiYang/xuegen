import { describe, expect, it } from "vitest";
import { buildAnswerNode } from "../../shared/canvas-ask.js";
import {
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasLessonSection,
} from "../../shared/canvas-doc.js";
import { LESSON_TARGET, buildTeachCardNode } from "../../shared/canvas-teach.js";
import { lessonContentOf } from "../../shared/canvas-lesson-content.js";
import { canvasLectureRawMarkdown } from "../lecture-raw.js";
import { buildFoldNode } from "../../shared/canvas-fold.js";
import { lessonMaterialMarkdown } from "./material.js";

const NOW = "2026-12-29T09:00:00.000Z";
const KEY = "math/D9";
const OTHER = "math/D10";
const SLUG = "discrete-math-epp";
const DATE = "2026-12-29";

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
    pages?: { from: number; to: number };
    tries?: unknown[];
    review?: Record<string, unknown>;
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
      ...(over.pages !== undefined ? { pages: over.pages } : {}),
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
  const xuegen: Record<string, unknown> = { ...node.xuegen };
  if (over.tries !== undefined) xuegen.tries = over.tries;
  if (over.review !== undefined) xuegen.review = over.review;
  return { ...node, xuegen: xuegen as CanvasDocNode["xuegen"] };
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

function materialOf(doc: CanvasDoc, key: string, lesson: CanvasLessonEntry): string {
  return lessonMaterialMarkdown(lessonContentOf(doc, key), lesson);
}

describe("lessonMaterialMarkdown", () => {
  it("groups cards by lesson section order and prints each card once", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 2));
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 2), {
          s1: { status: "done", plan: [{ title: "一" }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "二" }], cards: ["c2"] },
        }),
        cardNode("c2", { section: "s2", n: 1, title: "第二小节卡", paragraphs: ["第二段正文"] }),
        cardNode("c1", { section: "s1", n: 1, title: "第一小节卡", paragraphs: ["第一段正文"] }),
      ],
      { [KEY]: lesson },
    );
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("课次：D9");
    expect(text).toContain("主题：math/D9 主题");
    expect(text).toContain("讲了的小节：§5.1、§5.2");
    expect(text.indexOf("## §5.1")).toBeLessThan(text.indexOf("## §5.2"));
    expect(text.indexOf("第一小节卡")).toBeLessThan(text.indexOf("第二小节卡"));
    expect(text.match(/第一小节卡/g)).toHaveLength(1);
    expect(text.match(/第二小节卡/g)).toHaveLength(1);
  });

  it("puts quote, question, answer and follow-ups under the card in order", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1", { title: "讲解卡" }),
        answerNode("a1", "c1", {
          question: "第一问",
          quote: "引用原文",
          title: "第一答",
          paragraphs: ["第一段回答"],
        }),
        answerNode("a2", "a1", { question: "接着追问", title: "第二答", paragraphs: ["追问回答"] }),
      ],
      { [KEY]: lesson },
      [edge("e1", "c1", "a1"), edge("e2", "a1", "a2")],
    );
    const text = materialOf(doc, KEY, lesson);
    const cardAt = text.indexOf("讲解卡");
    const quoteAt = text.indexOf("引用：引用原文");
    const firstQuestionAt = text.indexOf("第一问");
    const firstAnswerAt = text.indexOf("第一段回答");
    const followQuestionAt = text.indexOf("接着追问");
    const followAnswerAt = text.indexOf("追问回答");
    expect(cardAt).toBeLessThan(quoteAt);
    expect(quoteAt).toBeLessThan(firstQuestionAt);
    expect(firstQuestionAt).toBeLessThan(firstAnswerAt);
    expect(firstAnswerAt).toBeLessThan(followQuestionAt);
    expect(followQuestionAt).toBeLessThan(followAnswerAt);
    expect(text).toContain("**追问**");
  });

  it("leaves out notes, linked cards, concepts, and other lesson cards", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1", { title: "本节讲解卡", paragraphs: ["本节正文"] }),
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
        cardNode("other", { lesson: OTHER, section: "s1", n: 2, title: "另一节卡", paragraphs: ["另一节正文"] }),
        answerNode("au", "c1", { question: "用户连线问题", title: "用户连线回答", paragraphs: ["用户连线正文"] }),
      ],
      { [KEY]: lesson, [OTHER]: entry(OTHER, SECTIONS.slice(0, 1)) },
      [
        edge("e1", "c1", "n1", "flow"),
        edge("e2", "c1", "k1", "ai"),
        edge("e3", "c1", "au", "user"),
      ],
    );
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("本节正文");
    expect(text).not.toContain("用户的笔记内容");
    expect(text).not.toContain("概念卡标题");
    expect(text).not.toContain("另一节卡");
    expect(text).not.toContain("用户连线问题");
    expect(text).not.toContain("用户连线正文");
  });

  it("writes both tries with UI wording, or says the lesson had no answer", () => {
    const tries = [
      { answer: "第一次的答案", verdict: "wrong", text: "再想想条件", at: NOW },
      { answer: "第二次的答案", verdict: "right", text: "这次对了", at: NOW },
    ];
    const answeredLesson = entry(KEY, SECTIONS.slice(0, 1));
    const answeredDoc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1", { check: "想一想题", tries })],
      { [KEY]: answeredLesson },
    );
    const answeredText = materialOf(answeredDoc, KEY, answeredLesson);
    expect(answeredText).toContain("**第 1 次 · 再想想**");
    expect(answeredText).toContain("第一次的答案");
    expect(answeredText).toContain("再想想条件");
    expect(answeredText).toContain("**第 2 次 · 对**");
    expect(answeredText).toContain("第二次的答案");
    expect(answeredText).toContain("这次对了");
    expect(answeredText).not.toContain("这一节没有答题");

    const silentLesson = entry(KEY, SECTIONS.slice(0, 1));
    const silentDoc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1", { check: "想一想题" })],
      { [KEY]: silentLesson },
    );
    const silentText = materialOf(silentDoc, KEY, silentLesson);
    expect(silentText).toContain("这一节没有答题");
    expect(silentText).not.toContain("#### 用户的作答");
  });

  it("distinguishes 用户的提问（学根回答的，不是答题） from 用户的作答", () => {
    const tries = [{ answer: "下标从 0 开始也可以", verdict: "right", text: "对", at: NOW }];
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1", { check: "想一想", tries }),
        answerNode("a1", "c1", {
          question: "下标一定要从 1 开始吗？",
          title: "不一定",
          paragraphs: ["下标可以从 0 或 1 开始。"],
        }),
      ],
      { [KEY]: lesson },
      [edge("e1", "c1", "a1")],
    );
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("#### 用户的作答");
    expect(text).toContain("#### 用户的提问（学根回答的，不是答题）");
    expect(text).toContain("用户问：下标一定要从 1 开始吗？");
    expect(text).toContain("学根答：不一定");
    expect(text).not.toMatch(/^问：/m);
    expect(text).not.toMatch(/^答：/m);
  });

  it("writes done, half-taught and not-taught sections with counts from the progress data", () => {
    const lesson = entry(KEY, SECTIONS);
    const plan = Array.from({ length: 18 }, (_, index) => ({ title: `点 ${index + 1}` }));
    const doc = docWith(
      [
        materialNode(SECTIONS, {
          s1: { status: "done", plan: [{ title: "一" }], cards: ["c1"] },
          s2: { status: "teaching", plan, cards: ["c2"] },
          s3: { status: "teaching", plan: [{ title: "三" }], cards: [] },
        }),
        cardNode("c1", { section: "s1" }),
        cardNode("c2", { section: "s2" }),
      ],
      { [KEY]: lesson },
    );
    const content = lessonContentOf(doc, KEY);
    expect(content.left).toEqual(["§5.2", "§5.3"]);
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("讲了的小节：§5.1、§5.2（讲了 1 张，计划 18 张）、§5.3（没讲）");
    expect(text).toContain("还没讲完的小节：§5.2、§5.3");
  });

  it("writes no-book lesson progress the same way and puts the finish date first", () => {
    const key = "physics/W3-2";
    const plan = Array.from({ length: 18 }, (_, index) => ({ title: `点 ${index + 1}` }));
    const lesson = entry(key, [], {
      topic: "热学复习",
      teach: { status: "teaching", plan, cards: ["n1"] },
    });
    const doc = docWith(
      [
        cardNode("n1", {
          lesson: key,
          material: LESSON_TARGET,
          section: key,
          n: 1,
          title: "温度卡",
          paragraphs: ["温度是平均动能。"],
        }),
      ],
      { [key]: lesson },
    );
    const content = lessonContentOf(doc, key);
    expect(content.left).toEqual(["热学复习"]);
    const text = lessonMaterialMarkdown(content, lesson, DATE);
    expect(text.startsWith("学完日期：2026-12-29\n课次：W3-2\n")).toBe(true);
    expect(text).toContain("讲了的小节：热学复习（讲了 1 张，计划 18 张）");
    expect(text).toContain("还没讲完的小节：热学复习");

    const zero = entry("math/W9", SECTIONS.slice(2), { topic: "还没开始" });
    const zeroDoc = docWith(
      [materialNode(SECTIONS.slice(2))],
      { "math/W9": zero },
    );
    const zeroText = materialOf(zeroDoc, "math/W9", zero);
    expect(zeroText).toContain("讲了的小节：§5.3（没讲）");
  });

  it("lists left and missing sections in the header, never putting missing into left", () => {
    const lesson = entry(KEY, SECTIONS, { missing: ["§5.9"] });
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
      { [KEY]: lesson },
    );
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("讲了的小节：§5.1");
    expect(text).toContain("还没讲完的小节：§5.2、§5.3");
    expect(text).toContain("没对上原书：§5.9");
    expect(text).not.toContain("还没讲完的小节：§5.9");
  });

  it("uses the card content now shown on the canvas and keeps doubt reviews after the card", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const fixed = cardNode("c1", {
      n: 1,
      title: "改过的卡",
      paragraphs: ["按原书改后的正文"],
      pages: { from: 12, to: 14 },
      review: { verdict: "ok", issues: [], model: "haiku-test", same: false },
    });
    const doubt = cardNode("c2", {
      n: 2,
      title: "存疑的卡",
      paragraphs: ["没改的正文"],
      review: {
        verdict: "doubt",
        issues: [{ claim: "原说法", book: "原书说", fix: "建议改" }],
        model: "haiku-test",
        same: true,
        kept: true,
      },
    });
    const doc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), fixed, doubt],
      { [KEY]: lesson },
    );
    const text = materialOf(doc, KEY, lesson);
    expect(text).toContain("按原书改后的正文");
    expect(text).not.toContain("旧正文");
    expect(text).toContain("PDF pp.12–14");
    expect(text).toContain("审核：已对照原书（haiku-test）");
    expect(text).toContain("没改的正文");
    expect(text.indexOf("没改的正文")).toBeLessThan(text.indexOf("审核存疑："));
    expect(text).toContain("「原说法」原书：原书说；建议：建议改");
  });

  it("strips action markers and escapes user headings so the hierarchy stays intact", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const tries = [
      {
        answer: "# 大标题\n⟦xuegen:open|x|y⟧退出的回答",
        verdict: "right",
        text: "批语里也有 ⟦xuegen:close⟧。",
        at: NOW,
      },
    ];
    const doc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1", { paragraphs: ["卡片正文"], tries }),
        answerNode("a1", "c1", {
          question: "问题 # 不是标题\n⟦xuegen:open|a|b⟧",
          quote: "# 引用里的大标题",
          paragraphs: ["# 回答里的大标题", "普通正文"],
        }),
      ],
      { [KEY]: lesson },
      [edge("e1", "c1", "a1")],
    );
    const text = lessonMaterialMarkdown(lessonContentOf(doc, KEY), lesson);
    expect(text).not.toContain("⟦xuegen:");
    const lines = text.split("\n");
    expect(lines.some((line) => line.startsWith("# 大标题"))).toBe(false);
    expect(lines.some((line) => line.startsWith("# 引用里的大标题"))).toBe(false);
    expect(lines.some((line) => line.startsWith("# 回答里的大标题"))).toBe(false);
    expect(text).toContain("\\# 大标题");
    expect(text).toContain("\\# 引用里的大标题");
    expect(text).toContain("\\# 回答里的大标题");
    expect(text).toContain("## §5.1");
    expect(text).toContain("### 第 1 张 · 卡c1");
  });

  it("works with another course, a W3-2 lesson id, a no-book lesson, and an empty lesson", () => {
    const otherKey = "physics/W3-2";
    const lesson = entry(otherKey, [], {
      topic: "热学复习",
      teach: { status: "done", plan: [{ title: "温度" }], cards: ["n1"] },
    });
    const doc = docWith(
      [
        cardNode("n1", {
          lesson: otherKey,
          material: LESSON_TARGET,
          section: otherKey,
          n: 1,
          title: "温度卡",
          paragraphs: ["温度是平均动能。"],
        }),
      ],
      { [otherKey]: lesson },
    );
    const text = lessonMaterialMarkdown(lessonContentOf(doc, otherKey), lesson);
    expect(text).toContain("课次：W3-2");
    expect(text).toContain("主题：热学复习");
    expect(text).toContain("讲了的小节：热学复习");
    expect(text).toContain("## 热学复习");
    expect(text).toContain("### 第 1 张 · 温度卡");
    expect(text).toContain("这一节没有答题");

    const empty = entry("math/W9", SECTIONS.slice(0, 1));
    const emptyDoc = docWith([], { "math/W9": empty });
    expect(() => lessonMaterialMarkdown(lessonContentOf(emptyDoc, "math/W9"), empty)).not.toThrow();
  });
});

describe("canvasLectureRawMarkdown", () => {
  it("writes the same header fields with the passed session id and keeps the body", () => {
    const body = lessonMaterialMarkdown({ cards: [], nodeIds: [], answered: false, left: [], missing: [] }, entry(KEY, []));
    const output = canvasLectureRawMarkdown({ slug: SLUG, date: DATE, id: "canvas-lesson-1", body });
    expect(output.startsWith(`---\nkind: lecture-raw\ncourse: ${SLUG}\ndate: ${DATE}\nsession: canvas-lesson-1\n---\n`)).toBe(true);
    expect(output).toContain(`# ${SLUG} · ${DATE} 上课原文`);
    expect(output).toContain("这一节没有答题");
    expect(output.endsWith("\n")).toBe(true);
    expect(output.endsWith("\n\n")).toBe(false);
  });

  it("returns just the header when the body is empty", () => {
    const output = canvasLectureRawMarkdown({ slug: SLUG, date: DATE, id: "id-1", body: "  \n" });
    expect(output).toBe(
      [
        "---",
        "kind: lecture-raw",
        `course: ${SLUG}`,
        `date: ${DATE}`,
        "session: id-1",
        "---",
        "",
        `# ${SLUG} · ${DATE} 上课原文`,
        "",
      ].join("\n"),
    );
  });
});

describe("lessonMaterialMarkdown fold card", () => {
  it("收起来的卡不影响后台材料内容", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const doc = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1")],
      { [KEY]: lesson },
    );
    const fold = buildFoldNode({
      id: "fold:1",
      lesson: KEY,
      topic: lesson.topic,
      open: false,
      at: NOW,
      x: 0,
      y: 0,
    });
    const withFold = { ...doc, nodes: [fold, ...doc.nodes] };
    expect(lessonMaterialMarkdown(lessonContentOf(withFold, KEY), lesson, DATE)).toBe(
      lessonMaterialMarkdown(lessonContentOf(doc, KEY), lesson, DATE),
    );
  });
});

describe("lessonMaterialMarkdown page labels", () => {
  it("writes printed pages for PDF materials with pageOffset, falls back to PDF pages, and leaves Markdown alone", () => {
    const lesson = entry(KEY, SECTIONS.slice(0, 1));
    const pdfDoc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1), {}),
        cardNode("c1", { pages: { from: 281, to: 282 } }),
      ],
      { [KEY]: lesson },
    );
    pdfDoc.nodes[0]!.xuegen.pageOffset = 23;
    expect(materialOf(pdfDoc, KEY, lesson)).toContain("原书 pp.258–259");
    pdfDoc.nodes[0]!.xuegen.pageOffset = 0;
    expect(materialOf(pdfDoc, KEY, lesson)).toContain("原书 pp.281–282");
    delete pdfDoc.nodes[0]!.xuegen.pageOffset;
    expect(materialOf(pdfDoc, KEY, lesson)).toContain("PDF pp.281–282");
    const single = docWith(
      [materialNode(SECTIONS.slice(0, 1)), cardNode("c1", { pages: { from: 5, to: 5 } })],
      { [KEY]: lesson },
    );
    single.nodes[0]!.xuegen.pageOffset = 23;
    expect(materialOf(single, KEY, lesson)).toContain("PDF p.5");
    const mdDoc = docWith(
      [
        materialNode(SECTIONS.slice(0, 1)),
        cardNode("c1", { pages: { from: 12, to: 14 } }),
      ],
      { [KEY]: lesson },
    );
    const md = mdDoc.nodes[0]!;
    md.xuegen.format = "md";
    md.xuegen.pageOffset = 23;
    expect(materialOf(mdDoc, KEY, lesson)).toContain("原书 pp.12–14");
  });
});
