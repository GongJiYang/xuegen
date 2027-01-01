import { describe, expect, it } from "vitest";
import { isDataRequest } from "./data-protocol.js";
import { CANVAS_EDGE_LIMIT, CANVAS_NODE_LIMIT, CANVAS_TEXT_LIMIT, CANVAS_TITLE_LIMIT, type CanvasDocNode, type CanvasPatch } from "./canvas-doc.js";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    text: id,
    xuegen: { kind: "note" },
    ...over,
  };
}

describe("isDataRequest — canvas.*", () => {
  it("接受合法的画布请求", () => {
    const patches: CanvasPatch[] = [
      {},
      { title: "新标题", subject: null },
      { addNodes: [node("a", { color: "1", xuegen: { kind: "card", cardId: "c1" } })] },
      { setNodes: [{ id: "a", x: 1.5, y: -2, text: "改", xuegen: { extra: { ok: true } } }] },
      { setNodes: [{ id: "a", color: null }] },
      { removeNodes: ["a"] },
      { raiseNodes: ["a", "b"] },
      { raiseNodes: [] },
      { addEdges: [{ id: "e", fromNode: "a", toNode: "b", label: "边", xuegen: { by: "flow", why: "原因" } }] },
      { setEdges: [{ id: "e", label: "改", xuegen: { by: "user" } }] },
      { setEdges: [{ id: "e", color: null }] },
      { removeEdges: ["e"] },
      { plugins: { teach: false, ask: null } },
      { type: "note" },
      { type: "book" },
      { type: null },
      { home: true },
      { setNodes: [{ id: "a", height: 120 }], quiet: true },
      { raiseNodes: ["a"], quiet: true },
    ];
    const valid: unknown[] = [
      { kind: "canvas.list" },
      { kind: "canvas.trashList" },
      { kind: "canvas.read", id: "2026-12-22-01" },
      { kind: "canvas.trash", id: "my-notes" },
      { kind: "canvas.restore", id: "2026-12-22-01" },
      { kind: "canvas.create", title: "第一章", subject: null },
      { kind: "canvas.create", title: "第一章", subject: "discrete-math" },
      { kind: "canvas.create", title: "第一章", subject: null, type: "note" },
      { kind: "canvas.create", title: "第一章", subject: "discrete-math", type: "book" },
      { kind: "canvas.openSubject", subject: "discrete-math", today: "2026-12-22" },
      ...patches.map((patch) => ({ kind: "canvas.patch", id: "2026-12-22-01", patch })),
    ];
    for (const request of valid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(true);
    }
  });

  it("拒绝缺字段、非法 id、未知键、非法坐标、非有限数、超限数组、超长文字与标题", () => {
    const invalid: unknown[] = [
      { kind: "canvas.read" },
      { kind: "canvas.read", id: "../x" },
      { kind: "canvas.read", id: "a/b" },
      { kind: "canvas.read", id: "" },
      { kind: "canvas.read", id: "ok", extra: 1 },
      { kind: "canvas.list", extra: 1 },
      { kind: "canvas.trashList", extra: 1 },
      { kind: "canvas.trash", id: "ok", extra: 1 },
      { kind: "canvas.restore", id: "ok", extra: 1 },
      { kind: "canvas.create", title: "x" },
      { kind: "canvas.create", title: "x", subject: 1 },
      { kind: "canvas.create", title: "x", subject: null, extra: 1 },
      { kind: "canvas.create", title: "x", subject: null, type: "别的" },
      { kind: "canvas.create", title: "x", subject: null, type: 1 },
      { kind: "canvas.create", title: "x".repeat(CANVAS_TITLE_LIMIT + 1), subject: null },
      { kind: "canvas.patch", id: "ok" },
      { kind: "canvas.patch", id: "ok", patch: {}, extra: 1 },
      { kind: "canvas.patch", id: "ok", patch: { unknown: true } },
      { kind: "canvas.patch", id: "ok", patch: { worked: "2026-12-22T09:00:00.000Z" } },
      { kind: "canvas.patch", id: "ok", patch: { quiet: false } },
      { kind: "canvas.patch", id: "ok", patch: { quiet: "yes" } },
      { kind: "canvas.patch", id: "ok", patch: { title: "x".repeat(CANVAS_TITLE_LIMIT + 1) } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: "no" } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { x: Number.NaN })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { y: Number.POSITIVE_INFINITY })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { width: "100" as unknown as number })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { text: "x".repeat(CANVAS_TEXT_LIMIT + 1) })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { extraField: 1 } as unknown as CanvasDocNode)] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { color: "9" as unknown as "1" })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { type: "group" as unknown as "text" })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { xuegen: { kind: "bad" as unknown as "note" } })] } },
      { kind: "canvas.patch", id: "ok", patch: { addNodes: [node("a", { xuegen: null as unknown as { kind: "note" } })] } },
      { kind: "canvas.patch", id: "ok", patch: { setNodes: [{ id: "a", x: Number.NaN }] } },
      { kind: "canvas.patch", id: "ok", patch: { setNodes: [{ id: "a", bad: 1 }] } },
      { kind: "canvas.patch", id: "ok", patch: { setNodes: [{ x: 1 }] } },
      { kind: "canvas.patch", id: "ok", patch: { removeNodes: [1] } },
      { kind: "canvas.patch", id: "ok", patch: { raiseNodes: "no" } },
      { kind: "canvas.patch", id: "ok", patch: { raiseNodes: [1] } },
      { kind: "canvas.patch", id: "ok", patch: { raiseNodes: [""] } },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: { raiseNodes: Array.from({ length: CANVAS_NODE_LIMIT + 1 }, (_, i) => `n${i}`) },
      },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: { addNodes: Array.from({ length: CANVAS_NODE_LIMIT + 1 }, (_, i) => node(`n${i}`)) },
      },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: {
          addEdges: Array.from({ length: CANVAS_EDGE_LIMIT + 1 }, (_, i) => ({
            id: `e${i}`,
            fromNode: "a",
            toNode: "b",
            xuegen: { by: "flow" as const },
          })),
        },
      },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: { addEdges: [{ id: "e", fromNode: "a", toNode: "b", extra: 1 }] },
      },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: { addEdges: [{ id: "e", fromNode: "a", toNode: "b", xuegen: { by: "bad" } }] },
      },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: { setEdges: [{ id: "e", xuegen: { by: "ai" }, unknown: 1 }] },
      },
      { kind: "canvas.patch", id: "ok", patch: { type: "别的" } },
      { kind: "canvas.patch", id: "ok", patch: { type: 1 } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: "no" } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: null } },
      { kind: "canvas.patch", id: "ok", patch: { home: false } },
      { kind: "canvas.patch", id: "ok", patch: { home: "true" } },
      { kind: "canvas.patch", id: "ok", patch: { home: null } },
      { kind: "canvas.patch", id: "ok", patch: { home: 1 } },
      { kind: "canvas.openSubject", subject: "discrete-math" },
      { kind: "canvas.openSubject", today: "2026-12-22" },
      { kind: "canvas.openSubject", subject: "Bad_Id", today: "2026-12-22" },
      { kind: "canvas.openSubject", subject: "discrete-math", today: "2026-02-30" },
      { kind: "canvas.openSubject", subject: "discrete-math", today: "2026-12-22", extra: 1 },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { Teach: false } } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { bad_key: false } } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { "": false } } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { ["a".repeat(41)]: false } } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { teach: "no" } } },
      { kind: "canvas.patch", id: "ok", patch: { plugins: { teach: 1 } } },
      {
        kind: "canvas.patch",
        id: "ok",
        patch: {
          plugins: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`p${i}`, true])),
        },
      },
    ];
    for (const request of invalid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(false);
    }
  });
});

function lesson(over: Record<string, unknown> = {}) {
  return {
    course: "orbits",
    lesson: "D9",
    topic: "轨道",
    sections: [{ material: "m1", section: "s2", label: "§5.2" }],
    missing: ["§5.3"],
    at: "2026-12-22T10:00:00.000Z",
    ...over,
  };
}

describe("isDataRequest — canvas.startLesson / lessons / learning", () => {
  it("accepts a valid startLesson request and lessons/learning patches", () => {
    const valid: unknown[] = [
      { kind: "canvas.startLesson", id: "2026-12-22-01", course: "orbits", lesson: "D9", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "stars-course", lesson: "L03", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "stars-course", lesson: "第 3 讲", today: "2026-12-22" },
      {
        kind: "canvas.patch",
        id: "my-canvas",
        patch: { lessons: { "orbits/D9": lesson(), "orbits/D10": null } },
      },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: "orbits/D9" } },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: null } },
      {
        kind: "canvas.patch",
        id: "my-canvas",
        patch: {
          free: { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-22T09:00:00.000Z" },
        },
      },
      { kind: "canvas.patch", id: "my-canvas", patch: { free: null } },
      {
        kind: "canvas.patch",
        id: "my-canvas",
        patch: {
          lessons: {
            "orbits/D9": lesson({
              finish: {
                record: "2026-12-22-01",
                at: "2026-12-22T09:30:00.000Z",
                undoable: true,
                from: { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-22T09:00:00.000Z" },
                partial: true,
              },
            }),
          },
        },
      },
    ];
    for (const request of valid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(true);
    }
  });

  it("rejects extra keys, bad ids, bad dates, empty lessons, and malformed lesson entries", () => {
    const invalid: unknown[] = [
      { kind: "canvas.startLesson", id: "2026-12-22-01", course: "orbits", lesson: "D9" },
      { kind: "canvas.startLesson", id: "2026-12-22-01", course: "orbits", lesson: "D9", today: "2026-12-22", extra: 1 },
      { kind: "canvas.startLesson", id: "../x", course: "orbits", lesson: "D9", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "a/b", course: "orbits", lesson: "D9", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "", course: "orbits", lesson: "D9", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "Bad_Course", lesson: "D9", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "orbits", lesson: "", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "orbits", lesson: "   ", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "orbits", lesson: "a/b", today: "2026-12-22" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "orbits", lesson: "D9", today: "2026-02-30" },
      { kind: "canvas.startLesson", id: "my-canvas", course: "orbits", lesson: "D9", today: "2026-12-22T00:00:00Z" },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: null } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: [] } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": "x" } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ extra: 1 }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ at: "nope" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ topic: 1 }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ missing: [1] }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ sections: "x" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ sections: [{ material: "m1", section: "s2", label: "§5.2", extra: 1 }] }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ lesson: "D10" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "Bad/D9": lesson() } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/": lesson({ lesson: "D9" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ courseTitle: "" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ courseTitle: 1 }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: "x" }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "bad", plan: [], cards: [] } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: "x", cards: [] } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: [{ title: "" }], cards: [] } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: [], cards: [1] } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: [], cards: [], tone: 5 } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: [], cards: [], extra: 1 } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { lessons: { "orbits/D9": lesson({ teach: { status: "teaching", plan: [], cards: [], ready: { card: { n: 1 }, summary: "s" } } }) } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: "x" } },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: "" } },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: 1 } },
      { kind: "canvas.patch", id: "my-canvas", patch: { learning: "orbits/D9", extra: 1 } },
      { kind: "canvas.patch", id: "my-canvas", patch: { free: { material: "m1", section: "s2" } } },
      { kind: "canvas.patch", id: "my-canvas", patch: { free: "x" } },
      {
        kind: "canvas.patch",
        id: "my-canvas",
        patch: {
          lessons: {
            "orbits/D9": lesson({
              finish: {
                record: "2026-12-22-01",
                at: "2026-12-22T09:30:00.000Z",
                undoable: true,
                from: { material: "m1", section: "s2", label: "§5.2 乙", at: "bad" },
              },
            }),
          },
        },
      },
      {
        kind: "canvas.patch",
        id: "my-canvas",
        patch: {
          lessons: {
            "orbits/D9": lesson({
              finish: {
                record: "2026-12-22-01",
                at: "2026-12-22T09:30:00.000Z",
                undoable: true,
                partial: false,
              },
            }),
          },
        },
      },
    ];
    for (const request of invalid) {
      expect(isDataRequest(request), JSON.stringify(request)).toBe(false);
    }
  });
});
