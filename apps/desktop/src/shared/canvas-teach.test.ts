import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import {
  buildTeachCardNode,
  isCanvasTeachRequest,
  isLessonTarget,
  LESSON_TARGET,
  teachCardMarkdown,
  type TeachCard,
} from "./canvas-teach.js";
import { estimateTeachCardHeight, placeTeachCard } from "./canvas-teach-placement.js";

const valid = {
  type: "canvas-teach",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  materialId: "m1",
  sectionId: "s1",
  action: "next",
};

describe("isCanvasTeachRequest", () => {
  it("accepts valid next, prepare and stop requests with an optional lesson", () => {
    expect(isCanvasTeachRequest(valid)).toBe(true);
    expect(isCanvasTeachRequest({ ...valid, action: "prepare" })).toBe(true);
    expect(isCanvasTeachRequest({ ...valid, action: "stop" })).toBe(true);
    expect(isCanvasTeachRequest({ ...valid, lesson: "orbits/D9" })).toBe(true);
    expect(isCanvasTeachRequest({ ...valid, action: "stop", lesson: "orbits/D15" })).toBe(true);
    expect(isHostToAgentMessage(valid)).toBe(true);
    expect(isHostToAgentMessage({ ...valid, action: "stop" })).toBe(true);
  });

  it("rejects malformed, extra and unknown fields", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...valid, requestId: "" },
      { ...valid, canvasId: "bad/id" },
      { ...valid, materialId: "" },
      { ...valid, materialId: "a\nb" },
      { ...valid, sectionId: "" },
      { ...valid, sectionId: "x".repeat(201) },
      { ...valid, action: "other" },
      { ...valid, lesson: "" },
      { ...valid, lesson: "D9" },
      { ...valid, lesson: "orbits/" },
      { ...valid, lesson: "Orbits/D9" },
      { ...valid, lesson: 9 },
      { ...valid, lesson: null },
      { ...valid, extra: true },
      { ...valid, type: "other" },
    ];
    for (const item of invalid) {
      expect(isCanvasTeachRequest(item as Record<string, unknown>), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});

describe("buildTeachCardNode", () => {
  const card: TeachCard = { n: 1, title: "定义", covers: [], paragraphs: ["正文"], terms: [] };
  const base = {
    id: "c1",
    x: 0,
    y: 0,
    height: 100,
    card,
    summary: "小结",
    source: { material: "m1", section: "s1", title: "第一节" },
    at: "2026-12-22T10:00:00.000Z",
  };

  it("writes xuegen.lesson only when given", () => {
    expect(buildTeachCardNode(base).xuegen).not.toHaveProperty("lesson");
    expect(buildTeachCardNode({ ...base, lesson: "orbits/D9" }).xuegen.lesson).toBe("orbits/D9");
  });
});

describe("placeTeachCard", () => {
  const material = { x: 100, y: 200, width: 320, height: 300 };
  const card: TeachCard = { n: 1, total: 2, title: "定义", covers: [], paragraphs: ["短段"], terms: [] };

  it("puts the first card 96 to the right of the material, top aligned", () => {
    const placed = placeTeachCard({
      material,
      previous: null,
      sectionHasCards: false,
      materialCards: [],
      obstacles: [],
      card,
    });
    expect(placed).toEqual({ x: 516, y: 200, height: estimateTeachCardHeight(card) });
  });

  it("puts the next card 48 below the previous card", () => {
    const previous = { x: 516, y: 200, w: 480, h: 300 };
    const placed = placeTeachCard({
      material,
      previous,
      sectionHasCards: true,
      materialCards: [previous],
      obstacles: [previous],
      card: { ...card, n: 2 },
    });
    expect(placed).toEqual({ x: 516, y: 548, height: estimateTeachCardHeight(card) });
  });

  it("starts a new column for a second section, 96 right of the material's rightmost column", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const placed = placeTeachCard({
      material,
      previous: null,
      sectionHasCards: false,
      materialCards: [first],
      obstacles: [first],
      card,
    });
    expect(placed.x).toBe(516 + 480 + 96);
    expect(placed.y).toBe(200);
  });

  it("keeps at most three cards in a column and starts the fourth to the right aligned with the first", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const second = { x: 516, y: 448, w: 480, h: 200 };
    const third = { x: 516, y: 696, w: 480, h: 200 };
    const placed4 = placeTeachCard({
      material,
      previous: third,
      sectionHasCards: true,
      materialCards: [first, second, third],
      obstacles: [first, second, third],
      sectionCards: [first, second, third],
      card: { ...card, n: 4 },
    });
    expect(placed4).toEqual({ x: 516 + 480 + 96, y: 200, height: estimateTeachCardHeight(card) });
    const fourth = { x: 1092, y: 200, w: 480, h: 200 };
    const placed5 = placeTeachCard({
      material,
      previous: fourth,
      sectionHasCards: true,
      materialCards: [first, second, third, fourth],
      obstacles: [first, second, third, fourth],
      sectionCards: [first, second, third, fourth],
      card: { ...card, n: 5 },
    });
    expect(placed5).toEqual({ x: 1092, y: 448, height: estimateTeachCardHeight(card) });
  });

  it("keeps the rule column when the previous card was dragged, and follows the first card's new spot", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const second = { x: 2000, y: 1000, w: 480, h: 200, moved: true };
    const placed3 = placeTeachCard({
      material,
      previous: second,
      sectionHasCards: true,
      materialCards: [first, second],
      obstacles: [first, second],
      sectionCards: [first, second],
      card: { ...card, n: 3 },
    });
    expect(placed3.x).toBe(516);
    expect(placed3.y).toBe(696);

    const movedFirst = { x: 1000, y: 700, w: 480, h: 200, moved: true };
    const placed2 = placeTeachCard({
      material,
      previous: movedFirst,
      sectionHasCards: true,
      materialCards: [movedFirst],
      obstacles: [movedFirst],
      sectionCards: [movedFirst],
      card: { ...card, n: 2 },
    });
    expect(placed2.x).toBe(1000);
    expect(placed2.y).toBe(948);
  });

  it("starts a new section to the right of every existing column of this material", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const fourth = { x: 1092, y: 200, w: 480, h: 200 };
    const placed = placeTeachCard({
      material,
      previous: null,
      sectionHasCards: false,
      materialCards: [first, fourth],
      obstacles: [first, fourth],
      card,
    });
    expect(placed.x).toBe(1092 + 480 + 96);
    expect(placed.y).toBe(200);
  });

  it("moves right then down when the computed spot overlaps another card", () => {
    const blocking = { x: 516, y: 200, w: 480, h: 200 };
    const placed = placeTeachCard({
      material,
      previous: null,
      sectionHasCards: false,
      materialCards: [],
      obstacles: [blocking],
      card,
    });
    expect(placed.x).toBeGreaterThan(516 + 480);
    expect(placed.y).toBe(200);
  });
});

describe("estimateTeachCardHeight", () => {
  it("uses 30 chars per line, line height 22, paragraph gap 8 and 120 head/tail", () => {
    const card: TeachCard = {
      n: 1,
      title: "t",
      covers: [],
      paragraphs: ["字".repeat(30), "字".repeat(31)],
      terms: [],
    };
    expect(estimateTeachCardHeight(card)).toBe(120 + 3 * 22 + 8);
  });
});

describe("teachCardMarkdown", () => {
  it("renders title, body, check and PDF pages", () => {
    const text = teachCardMarkdown({
      n: 2,
      total: 3,
      title: "函数的复合",
      covers: [],
      paragraphs: ["先看定义。", "再看例子。"],
      check: "算一下 $f(g(1))$。",
      terms: ["复合"],
      pages: { from: 12, to: 14 },
    });
    expect(text).toContain("函数的复合");
    expect(text).toContain("先看定义。");
    expect(text).toContain("再看例子。");
    expect(text).toContain("想一想：算一下 $f(g(1))$。");
    expect(text).toContain("pp.12–14");
  });

  it("uses a passed page label and keeps the old format when none is passed", () => {
    const card: TeachCard = {
      n: 1,
      title: "定义",
      covers: [],
      paragraphs: ["正文"],
      terms: [],
      pages: { from: 281, to: 282 },
    };
    expect(teachCardMarkdown(card)).toContain("原书 pp.281–282");
    expect(teachCardMarkdown(card, "原书 pp.258–259")).toContain("原书 pp.258–259");
    expect(teachCardMarkdown(card, "原书 pp.258–259")).not.toContain("281");
    expect(buildTeachCardNode({
      id: "c1",
      x: 0,
      y: 0,
      height: 100,
      card,
      summary: "小结",
      source: { material: "m1", section: "s1", title: "第一节" },
      at: "2026-12-22T10:00:00.000Z",
      pagesLabel: "原书 pp.258–259",
    }).text).toContain("原书 pp.258–259");
  });
});

describe("placeTeachCard with answer cards", () => {
  const material = { x: 100, y: 200, width: 320, height: 300 };
  const card: TeachCard = { n: 1, total: 2, title: "定义", covers: [], paragraphs: ["短段"], terms: [] };

  it("starts a new section after the rightmost answer card", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const answer = { x: 1044, y: 200, w: 340, h: 200 };
    const placed = placeTeachCard({
      material,
      previous: null,
      sectionHasCards: false,
      materialCards: [first],
      obstacles: [first, answer],
      card,
      answerCards: [answer],
    });
    expect(placed.x).toBe(1044 + 340 + 96);
    expect(placed.y).toBe(200);
  });

  it("starts a new column inside a section after its answer cards", () => {
    const first = { x: 516, y: 200, w: 480, h: 200 };
    const second = { x: 516, y: 448, w: 480, h: 200 };
    const third = { x: 516, y: 696, w: 480, h: 200 };
    const answer = { x: 1044, y: 200, w: 340, h: 200 };
    const placed = placeTeachCard({
      material,
      previous: third,
      sectionHasCards: true,
      materialCards: [first, second, third],
      obstacles: [first, second, third, answer],
      sectionCards: [first, second, third],
      answerCards: [answer],
      card: { ...card, n: 4 },
    });
    expect(placed.x).toBe(1044 + 340 + 96);
    expect(placed.y).toBe(200);
  });
});

describe("lesson target requests", () => {
  it("accepts @lesson only when sectionId is the same lesson key and lesson is present", () => {
    const target = { ...valid, materialId: LESSON_TARGET, sectionId: "ds/L03", lesson: "ds/L03" };
    expect(isLessonTarget(LESSON_TARGET, "ds/L03", "ds/L03")).toBe(true);
    expect(isCanvasTeachRequest(target)).toBe(true);
    expect(isCanvasTeachRequest({ ...target, lesson: "ds/第 3 讲", sectionId: "ds/第 3 讲" })).toBe(true);
    expect(isHostToAgentMessage({ ...target, action: "prepare" })).toBe(true);
    expect(isHostToAgentMessage({ ...target, action: "stop" })).toBe(true);
  });

  it("rejects @lesson paired with another section, a missing lesson, or a non-lesson section", () => {
    const base = { ...valid, materialId: LESSON_TARGET };
    const invalid: unknown[] = [
      { ...base, sectionId: "s1", lesson: "s1" },
      { ...base, sectionId: "ds/L03" },
      { ...base, sectionId: "ds/L03", lesson: "ds/L04" },
      { ...base, sectionId: "L03", lesson: "L03" },
      { ...base, sectionId: "Bad/D3", lesson: "Bad/D3" },
    ];
    for (const item of invalid) {
      expect(isCanvasTeachRequest(item as Record<string, unknown>), JSON.stringify(item)).toBe(false);
    }
    expect(isLessonTarget(LESSON_TARGET, "ds/D9", "ds/D10")).toBe(false);
    expect(isCanvasTeachRequest({ ...valid, materialId: "m1", sectionId: "s1", lesson: "ds/D9" })).toBe(true);
  });
});
