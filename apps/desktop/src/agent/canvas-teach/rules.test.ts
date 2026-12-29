// @vitest-environment node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode, CanvasLessonEntry, CanvasPatch } from "../../shared/canvas-doc.js";
import type { CanvasTeachRequest } from "../../shared/canvas-teach.js";
import { LESSON_TARGET } from "../../shared/canvas-teach.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { readSectionText } from "../canvas/read-section.js";
import { runCanvasAsk } from "../canvas-ask/run.js";
import { answerResponse, makeAskDeps, setupAskFixture } from "../canvas-ask/test-helpers.js";
import { runCanvasGrade } from "../canvas-grade/run.js";
import { runCanvasLink } from "../canvas-link/run.js";
import { runCanvasReview } from "../canvas-review/run.js";
import { runCanvasFind } from "../canvas-find/run.js";
import { addMaterial } from "../material/add.js";
import { startLesson } from "../canvas-course/lesson.js";
import { runCanvasTeach } from "./run.js";
import {
  firstResponse,
  makeDeps,
  nextResponse,
  NOW,
  setupFixture,
  type Fixture,
} from "./test-helpers.js";

const fixtures: Fixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});

function fixture(options: Parameters<typeof setupFixture>[0] = {}): Fixture {
  const created = setupFixture(options);
  fixtures.push(created);
  return created;
}

function canvasPath(f: Fixture): string {
  return `${f.vault}/wiki/canvases/${f.canvasId}.canvas`;
}

function rawOf(f: Fixture): Record<string, unknown> {
  return JSON.parse(readFileSync(canvasPath(f), "utf8")) as Record<string, unknown>;
}

function writeRaw(f: Fixture, raw: Record<string, unknown>): void {
  writeFileSync(canvasPath(f), `${JSON.stringify(raw, null, 2)}\n`, "utf8");
}

function request(overrides: Partial<CanvasTeachRequest> = {}): CanvasTeachRequest {
  return {
    type: "canvas-teach",
    requestId: "r1",
    canvasId: "canvas",
    materialId: "m1",
    sectionId: "s1",
    action: "next",
    ...overrides,
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function cardNodes(f: Fixture): CanvasDocNode[] {
  return readCanvas(f.vault, f.canvasId).nodes.filter((node) => node.xuegen.kind === "card");
}

function materialNode(f: Fixture, id = "m1"): CanvasDocNode {
  const found = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === id);
  if (found === undefined) throw new Error("no material");
  return found;
}

function teachOf(f: Fixture, section = "s1"): unknown {
  const material = materialNode(f);
  return (material.xuegen.teach as Record<string, unknown>)[section];
}

function lessonEntry(key: string, material = "m1", section = "s1"): CanvasLessonEntry {
  const slash = key.indexOf("/");
  return {
    course: key.slice(0, slash),
    lesson: key.slice(slash + 1),
    courseTitle: "课",
    topic: "主题",
    sections: [{ material, section, label: "§5.1" }],
    missing: [],
    at: NOW,
  };
}

function addLesson(f: Fixture, key: string): void {
  patchCanvas(f.vault, f.canvasId, { lessons: { [key]: lessonEntry(key) } }, NOW);
}

function lessonCardNode(id: string, xuegen: Record<string, unknown> = {}, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 200,
    text: "## 第 1 张 · 定义卡\n\n正文",
    ...over,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 2, title: "定义卡", covers: ["定义"], paragraphs: ["正文"], check: "为什么？", terms: ["定义"] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "第一节" },
      at: NOW,
      lesson: "math/D9",
      ...xuegen,
    },
  };
}

function deleteCardLikeUser(f: Fixture, id: string): void {
  const doc = readCanvas(f.vault, f.canvasId);
  const node = doc.nodes.find((item) => item.id === id);
  const patch: CanvasPatch = { removeNodes: [id] };
  if (node !== undefined && node.xuegen.kind === "card") {
    const source = node.xuegen.source as Record<string, unknown> | undefined;
    if (source?.material === LESSON_TARGET && typeof node.xuegen.lesson === "string") {
      const key = node.xuegen.lesson;
      const entry = doc.xuegen.lessons?.[key];
      if (entry?.teach !== undefined) {
        patch.lessons = {
          [key]: { ...entry, teach: { ...entry.teach, cards: entry.teach.cards.filter((item) => item !== id) } },
        };
      }
    } else if (typeof source?.material === "string" && typeof source.section === "string") {
      const material = doc.nodes.find((item) => item.id === source.material);
      const teach = material?.xuegen.teach as Record<string, { cards?: string[] }> | undefined;
      const state = teach?.[source.section];
      if (material !== undefined && teach !== undefined && state !== undefined) {
        patch.setNodes = [
          {
            id: material.id,
            xuegen: {
              teach: {
                ...teach,
                [source.section]: {
                  ...state,
                  cards: (state.cards ?? []).filter((item) => item !== id),
                },
              },
            },
          },
        ];
      }
    }
  }
  patchCanvas(f.vault, f.canvasId, patch, NOW);
}

function reviewDeps(
  f: Fixture,
  options: {
    completeReview?: (systemPrompt: string, user: string) => Promise<string>;
    completeTeach?: (systemPrompt: string, user: string) => Promise<string>;
  } = {},
) {
  return {
    readDoc: (canvasId: string) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId: string, patch: CanvasPatch, now: string) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    readSection: (material: Parameters<typeof readSectionText>[1], section: Parameters<typeof readSectionText>[2], range?: Parameters<typeof readSectionText>[3]) =>
      readSectionText(f.vault, material, section, range),
    completeReview: options.completeReview ?? (() => Promise.resolve('{"verdict":"ok","issues":[]}')),
    reviewModel: { id: "review-model", same: false },
    completeTeach: options.completeTeach ?? (() => Promise.resolve("{}")),
    settings: () => normalizeLearning({}),
    now: () => NOW,
  };
}

function linkDeps(f: Fixture, complete: (systemPrompt: string, user: string) => Promise<string>) {
  let nextId = 1;
  return {
    readDoc: (canvasId: string) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId: string, patch: CanvasPatch, now: string) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    complete,
    settings: () => normalizeLearning({}),
    now: () => NOW,
    newId: (prefix: string) => `${prefix}${nextId++}`,
  };
}

function askDepsFor(f: Fixture, complete: (systemPrompt: string, user: string) => Promise<string>) {
  let nextId = 1;
  return {
    readDoc: (canvasId: string) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId: string, patch: CanvasPatch, now: string) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    readSection: (material: Parameters<typeof readSectionText>[1], section: Parameters<typeof readSectionText>[2], range?: Parameters<typeof readSectionText>[3]) =>
      readSectionText(f.vault, material, section, range),
    complete,
    settings: () => normalizeLearning({}),
    now: () => NOW,
    newId: (prefix: string) => `${prefix}${nextId++}`,
  };
}

function gradeDeps(f: Fixture, complete: (systemPrompt: string, user: string) => Promise<string>) {
  return {
    readDoc: (canvasId: string) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId: string, patch: CanvasPatch, now: string) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    readSection: (material: Parameters<typeof readSectionText>[1], section: Parameters<typeof readSectionText>[2], range?: Parameters<typeof readSectionText>[3]) =>
      readSectionText(f.vault, material, section, range),
    complete,
    now: () => NOW,
  };
}

const PLAN_THREE = [
  { title: "定义", from: 1, to: 2 },
  { title: "例子", from: 3, to: 4 },
  { title: "小结", from: 1, to: 4 },
];

function firstThree(): string {
  return firstResponse({
    plan: PLAN_THREE,
    card: { total: 3, pages: { from: 1, to: 2 } },
  });
}

describe("规则 2：少了不等于删了，删了不复活", () => {
  it("删掉讲解卡时后台正在写下一张：卡不回来，进度和线里都没有；撤销后下一张不重不漏", async () => {
    const f = fixture();
    addLesson(f, "math/D9");
    const second = deferred<string>();
    const third = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstThree())
      .mockImplementationOnce(() => second.promise)
      .mockImplementationOnce(() => third.promise);
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId, lesson: "math/D9" }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected first card");
    const deletedId = first.nodeId;
    const beforeDelete = readCanvas(f.vault, f.canvasId);
    const deletedNode = beforeDelete.nodes.find((node) => node.id === deletedId)!;
    const deletedEdges = beforeDelete.edges.filter(
      (edge) => edge.fromNode === deletedId || edge.toNode === deletedId,
    );
    const writing = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", lesson: "math/D9" }),
      deps,
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    deleteCardLikeUser(f, deletedId);
    expect(teachOf(f)).toMatchObject({ cards: [] });
    second.resolve(nextResponse({ n: 2, total: 3, card: { pages: { from: 3, to: 4 } } }));
    const secondReply = await writing;
    if (!secondReply.ok || secondReply.nodeId === undefined) throw new Error("expected second card");
    const afterSecond = readCanvas(f.vault, f.canvasId);
    expect(afterSecond.nodes.some((node) => node.id === deletedId)).toBe(false);
    expect(cardNodes(f).map((node) => node.id)).toEqual([secondReply.nodeId]);
    expect(cardNodes(f)[0]?.xuegen.card).toMatchObject({ n: 2 });
    expect(teachOf(f)).toMatchObject({ cards: [secondReply.nodeId] });
    expect(afterSecond.edges.some((edge) => edge.fromNode === deletedId || edge.toNode === deletedId)).toBe(false);
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [deletedNode],
        addEdges: deletedEdges,
        setNodes: [
          {
            id: "m1",
            xuegen: {
              teach: {
                s1: {
                  ...(teachOf(f) as Record<string, unknown>),
                  cards: [deletedId, secondReply.nodeId],
                },
              },
            },
          },
        ],
      },
      NOW,
    );
    const nextWriting = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r3", lesson: "math/D9" }),
      deps,
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(3));
    third.resolve(nextResponse({ n: 3, total: 3, card: { pages: { from: 1, to: 4 } } }));
    const thirdReply = await nextWriting;
    expect(thirdReply).toMatchObject({ ok: true, done: true });
    const all = cardNodes(f).map((node) => (node.xuegen.card as { n: number }).n).sort((a, b) => a - b);
    expect(all).toEqual([1, 2, 3]);
    expect(new Set(all).size).toBe(3);
  });

  it("删掉正在审的讲解卡：审稿结果不写回，卡不回来，进度里也没有它", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1")] }, NOW);
    patchCanvas(
      f.vault,
      f.canvasId,
      { setNodes: [{ id: "m1", xuegen: { teach: { s1: { status: "teaching", plan: [{ title: "A" }], cards: ["c1"] } } } }] },
      NOW,
    );
    const review = deferred<string>();
    const completeReview = vi.fn(() => review.promise);
    const writing = runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", action: "check" },
      reviewDeps(f, { completeReview }),
    );
    await vi.waitFor(() => expect(completeReview).toHaveBeenCalledTimes(1));
    deleteCardLikeUser(f, "c1");
    review.resolve('{"verdict":"doubt","issues":[{"claim":"甲","book":"乙","fix":"丙"}]}');
    const reply = await writing;
    expect(reply).toMatchObject({ ok: true, review: null });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => node.id === "c1")).toBe(false);
    expect(teachOf(f)).toMatchObject({ cards: [] });
    expect(doc.edges.some((edge) => edge.fromNode === "c1" || edge.toNode === "c1")).toBe(false);
  });

  it("删掉正在连线的讲解卡：不写回线，卡不回来", async () => {
    const f = fixture();
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          lessonCardNode("c1", { lesson: "math/D8", source: { material: "other", section: "s0", title: "别处" } }, { x: 0, y: 0 }),
          lessonCardNode("c2", { lesson: "math/D9", source: { material: "m1", section: "s1", title: "第一节" } }, { x: 500, y: 0 }),
        ],
      },
      NOW,
    );
    const link = deferred<string>();
    const complete = vi.fn(() => link.promise);
    const writing = runCanvasLink(
      { type: "canvas-link", requestId: "r1", canvasId: f.canvasId, nodeId: "c2" },
      linkDeps(f, complete),
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    deleteCardLikeUser(f, "c2");
    link.resolve(
      JSON.stringify({
        to: 1,
        from_quote: "旧句",
        new_quote: "新句",
        strength: 5,
        label: "有关",
        reason: "两处讲的是同一件事。",
      }),
    );
    const reply = await writing;
    expect(reply).toMatchObject({ ok: true, edgeId: null });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => node.id === "c2")).toBe(false);
    expect(doc.edges).toEqual([]);
  });

  it("删掉正在按原书改的讲解卡：不写回改稿，卡不回来，进度里也没有它", async () => {
    const f = fixture();
    const doubt = {
      verdict: "doubt",
      issues: [{ claim: "甲", book: "乙", fix: "丙" }],
      model: "review-model",
      same: false,
    };
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1", { review: doubt })] }, NOW);
    patchCanvas(
      f.vault,
      f.canvasId,
      { setNodes: [{ id: "m1", xuegen: { teach: { s1: { status: "teaching", plan: [{ title: "A" }], cards: ["c1"] } } } }] },
      NOW,
    );
    const fix = deferred<string>();
    const completeTeach = vi.fn(() => fix.promise);
    const completeReview = vi.fn();
    const writing = runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", action: "fix" },
      reviewDeps(f, { completeTeach, completeReview }),
    );
    await vi.waitFor(() => expect(completeTeach).toHaveBeenCalledTimes(1));
    deleteCardLikeUser(f, "c1");
    fix.resolve(
      JSON.stringify({
        card: {
          n: 1,
          total: 2,
          title: "定义卡",
          covers: ["定义"],
          paragraphs: ["改好的正文。"],
          check: "为什么？",
          terms: ["定义"],
        },
        summary: "改好的小结。",
      }),
    );
    const reply = await writing;
    expect(reply).toMatchObject({ ok: true, review: null });
    expect(completeReview).not.toHaveBeenCalled();
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => node.id === "c1")).toBe(false);
    expect(teachOf(f)).toMatchObject({ cards: [] });
  });

  it("用户删掉课本、后台正在写它的卡：安静结束，不建卡也不覆盖文件", async () => {
    const f = fixture();
    const writing = deferred<string>();
    const complete = vi.fn(() => writing.promise);
    const pending = runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    const before = readFileSync(canvasPath(f), "utf8");
    writing.resolve(firstResponse());
    const reply = await pending;
    expect(reply).toEqual({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    expect(readCanvas(f.vault, f.canvasId).nodes).toHaveLength(0);
  });

  it("后台写卡时删掉提问卡、概念卡、笔记：都不回来", async () => {
    const f = fixture();
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          { id: "n1", type: "text", x: 1000, y: 0, width: 340, height: 80, text: "笔记", xuegen: { kind: "note" } },
          {
            id: "k1",
            type: "file",
            file: "wiki/knowledge/concepts/demo/010-a.md",
            x: 1200,
            y: 0,
            width: 480,
            height: 260,
            text: "概念",
            xuegen: {
              kind: "concept",
              path: "wiki/knowledge/concepts/demo/010-a.md",
              title: "甲",
              summary: "甲的定义",
              course: "demo",
              chapter: null,
              section: null,
              pages: null,
              lesson: null,
              lessonDate: null,
            },
          },
          {
            id: "a1",
            type: "text",
            x: 1400,
            y: 0,
            width: 340,
            height: 160,
            text: "回答",
            xuegen: {
              kind: "answer",
              answer: { question: "问", title: "答", paragraphs: ["答"] },
              summary: "答",
              source: { node: null },
              at: NOW,
            },
          },
        ],
      },
      NOW,
    );
    const writing = deferred<string>();
    const complete = vi.fn(() => writing.promise);
    const pending = runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["n1", "k1", "a1"] }, NOW);
    writing.resolve(firstResponse());
    const reply = await pending;
    expect(reply).toMatchObject({ ok: true, nodeId: expect.any(String) });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => ["n1", "k1", "a1"].includes(node.id))).toBe(false);
    expect(doc.nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(1);
  });

  it("后台写回答时删掉被问的笔记、概念卡、问答卡：都不回来", async () => {
    const f = setupAskFixture({
      extraNodes: [
        { id: "n1", type: "text", x: 2000, y: 0, width: 340, height: 80, text: "笔记", xuegen: { kind: "note" } },
        {
          id: "k1",
          type: "file",
          file: "wiki/knowledge/concepts/demo/010-a.md",
          x: 2200,
          y: 0,
          width: 480,
          height: 260,
          text: "概念",
          xuegen: {
            kind: "concept",
            path: "wiki/knowledge/concepts/demo/010-a.md",
            title: "甲",
            summary: "甲的定义",
            course: "demo",
            chapter: null,
            section: null,
            pages: null,
            lesson: null,
            lessonDate: null,
          },
        },
      ],
    });
    fixtures.push(f);
    const writing = deferred<string>();
    const complete = vi.fn(() => writing.promise);
    const pending = runCanvasAsk(
      { type: "canvas-ask", requestId: "r1", canvasId: f.canvasId, nodeId: "n1", question: "为什么？" },
      makeAskDeps(f, { complete }),
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["n1", "k1"] }, NOW);
    writing.resolve(answerResponse());
    const reply = await pending;
    expect(reply).toMatchObject({ ok: true });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => ["n1", "k1"].includes(node.id))).toBe(false);
    if (reply.ok) expect(doc.edges.some((edge) => edge.toNode === reply.nodeId)).toBe(false);
  });

  it.each(["half", "missing"] as const)("后台写卡时文件暂时读不出来（%s）：不当成空画布，不覆盖，恢复后还能再试", async (mode) => {
    const f = fixture();
    const saved = readFileSync(canvasPath(f), "utf8");
    const first = deferred<string>();
    const complete = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(firstResponse());
    const deps = makeDeps(f, { complete });
    const writing = runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    if (mode === "half") writeFileSync(canvasPath(f), '{"nodes":[', "utf8");
    else rmSync(canvasPath(f));
    const broken = mode === "half" ? readFileSync(canvasPath(f), "utf8") : null;
    first.resolve(firstResponse());
    const failed = await writing;
    expect(failed.ok).toBe(false);
    if (mode === "half") expect(readFileSync(canvasPath(f), "utf8")).toBe(broken);
    else expect(existsSync(canvasPath(f))).toBe(false);
    writeFileSync(canvasPath(f), saved, "utf8");
    const retried = await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    expect(retried).toMatchObject({ ok: true, nodeId: expect.any(String) });
    expect(cardNodes(f)).toHaveLength(1);
  });
});

describe("规则 3：同一张卡从头到尾一个身份，编号不重不漏", () => {
  it("讲课写完 → 审稿 → 按原书改 → 撤销：始终只有同一张卡", async () => {
    const f = fixture();
    addLesson(f, "math/D9");
    const teachResponse = firstResponse({
      plan: [{ title: "定义", from: 1, to: 2 }],
      card: { total: 1, pages: { from: 1, to: 2 } },
    });
    const taught = await runCanvasTeach(
      request({ canvasId: f.canvasId, lesson: "math/D9" }),
      makeDeps(f, { complete: vi.fn().mockResolvedValue(teachResponse) }),
    );
    if (!taught.ok || taught.nodeId === undefined) throw new Error("expected card");
    const cardId = taught.nodeId;
    expect(cardNodes(f)).toHaveLength(1);
    const doubt = '{"verdict":"doubt","issues":[{"claim":"甲","book":"乙","fix":"丙"}]}';
    const completeReview = vi
      .fn()
      .mockResolvedValueOnce(doubt)
      .mockResolvedValueOnce('{"verdict":"ok","issues":[]}');
    const checked = await runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: cardId, action: "check" },
      reviewDeps(f, { completeReview }),
    );
    expect(checked).toMatchObject({ ok: true, review: { verdict: "doubt" } });
    expect(cardNodes(f).map((node) => node.id)).toEqual([cardId]);
    const fixed = await runCanvasReview(
      { type: "canvas-review", requestId: "r2", canvasId: f.canvasId, nodeId: cardId, action: "fix" },
      reviewDeps(f, {
        completeReview,
        completeTeach: vi.fn().mockResolvedValue(
          JSON.stringify({
            card: {
              n: 1,
              total: 1,
              title: "改后的定义",
              covers: ["定义"],
              paragraphs: ["改后的正文。"],
              check: "为什么？",
              terms: ["定义"],
            },
            summary: "改后的小结。",
          }),
        ),
      }),
    );
    expect(fixed.ok).toBe(true);
    if (!fixed.ok || fixed.before === undefined) throw new Error("expected before");
    expect(cardNodes(f).map((node) => node.id)).toEqual([cardId]);
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        setNodes: [
          {
            id: cardId,
            ...(fixed.before.text === undefined ? {} : { text: fixed.before.text }),
            xuegen: {
              card: fixed.before.card,
              summary: fixed.before.summary,
              review: fixed.before.review,
            },
          },
        ],
      },
      NOW,
    );
    const restored = cardNodes(f);
    expect(restored.map((node) => node.id)).toEqual([cardId]);
    expect(restored[0]?.xuegen.card).toMatchObject({ title: "定义卡" });
    expect(restored[0]?.xuegen.review).toMatchObject({ verdict: "doubt" });
  });

  it("连点讲下一张、两个窗口同时点讲下一张：只写一张，下一张编号接着来", async () => {
    const f = fixture();
    const first = deferred<string>();
    const second = deferred<string>();
    const complete = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const deps = makeDeps(f, { complete });
    const wave1 = [
      runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps),
      runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps),
      runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r3" }), deps),
    ];
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    first.resolve(firstResponse({ plan: PLAN_THREE, card: { total: 3, pages: { from: 1, to: 2 } } }));
    const firstReplies = await Promise.all(wave1);
    const firstIds = new Set(firstReplies.map((reply) => (reply.ok ? reply.nodeId : undefined)));
    expect(firstIds.size).toBe(1);
    expect(cardNodes(f)).toHaveLength(1);
    expect(cardNodes(f)[0]?.xuegen.card).toMatchObject({ n: 1 });
    const wave2 = [
      runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r4" }), deps),
      runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r5" }), deps),
    ];
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    second.resolve(nextResponse({ n: 2, total: 3, card: { pages: { from: 3, to: 4 } } }));
    const secondReplies = await Promise.all(wave2);
    const secondIds = new Set(secondReplies.map((reply) => (reply.ok ? reply.nodeId : undefined)));
    expect(secondIds.size).toBe(1);
    const numbers = cardNodes(f).map((node) => (node.xuegen.card as { n: number }).n).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2]);
  });

  it("停下又继续：模型只写一次，编号不跳，进度连续", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse({ plan: PLAN_THREE, card: { total: 3, pages: { from: 1, to: 2 } } }))
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected first");
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }), deps);
    const resumed = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r3" }), deps);
    pending.resolve(nextResponse({ n: 2, total: 3, card: { pages: { from: 3, to: 4 } } }));
    const [stoppedWriting, resumedReply] = await Promise.all([writing, resumed]);
    expect(stoppedWriting).toMatchObject({ ok: true, nodeId: expect.any(String) });
    expect(resumedReply).toMatchObject({ ok: true, nodeId: expect.any(String) });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(cardNodes(f)).toHaveLength(2);
    const numbers = cardNodes(f).map((node) => (node.xuegen.card as { n: number }).n).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2]);
    expect(teachOf(f)).toMatchObject({ cards: [first.nodeId, expect.any(String)] });
  });
});

function fixedResponse(paragraphs: string[], title = "改好的卡"): string {
  return JSON.stringify({
    card: {
      n: 1,
      total: 2,
      title,
      covers: ["定义"],
      paragraphs,
      check: "为什么？",
      terms: ["定义"],
    },
    summary: "改好的小结。",
  });
}

describe("讲课不留改口", () => {
  it("正文有改口就带原因重试一次，取没有改口的那份", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse({ card: { paragraphs: ["先算一下；不对，这里只多 2 分。"] } }))
      .mockResolvedValueOnce(firstResponse({ card: { paragraphs: ["这里只多 2 分。"] } }));
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true });
    expect(complete).toHaveBeenCalledTimes(2);
    const retryUser = complete.mock.calls[1]?.[1] as string;
    expect(retryUser).toContain("上一次的输出有问题：");
    expect(retryUser).toContain("改口");
    const card = cardNodes(f)[0];
    expect((card?.xuegen.card as { paragraphs: string[] }).paragraphs).toEqual(["这里只多 2 分。"]);
  });

  it("想一想里有改口也重试；两次都有改口就收下第二份", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse({ card: { check: "等等，这个问法对吗？", paragraphs: ["第一份"] } }))
      .mockResolvedValueOnce(firstResponse({ card: { check: "说错了，为什么？", paragraphs: ["第二份"] } }));
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true });
    expect(complete).toHaveBeenCalledTimes(2);
    const card = cardNodes(f)[0];
    expect((card?.xuegen.card as { paragraphs: string[] }).paragraphs).toEqual(["第二份"]);
  });

  it("按原书改同样检查改口，取没有改口的那份", async () => {
    const f = fixture();
    const doubt = {
      verdict: "doubt",
      issues: [{ claim: "甲", book: "乙", fix: "丙" }],
      model: "review-model",
      same: false,
    };
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1", { review: doubt })] }, NOW);
    const completeTeach = vi
      .fn()
      .mockResolvedValueOnce(fixedResponse(["重新算，应该这样。"]))
      .mockResolvedValueOnce(fixedResponse(["应该这样。"]));
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    const reply = await runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", action: "fix" },
      reviewDeps(f, { completeTeach, completeReview }),
    );
    expect(reply.ok).toBe(true);
    expect(completeTeach).toHaveBeenCalledTimes(2);
    expect((completeTeach.mock.calls[1]?.[1] as string)).toContain("改口");
    const card = cardNodes(f)[0];
    expect((card?.xuegen.card as { paragraphs: string[] }).paragraphs).toEqual(["应该这样。"]);
  });
});

function richFixture(): Fixture {
  const f = fixture();
  const raw = rawOf(f);
  raw.unknownTop = { keep: true };
  (raw.xuegen as Record<string, unknown>).extraDoc = 7;
  const nodes = raw.nodes as Array<Record<string, unknown>>;
  const m1 = nodes.find((node) => node.id === "m1")!;
  (m1.xuegen as Record<string, unknown>).materialExtra = "keep";
  nodes.push(
    {
      id: "n1",
      type: "text",
      x: 5000,
      y: 0,
      width: 340,
      height: 80,
      text: "用户正在编辑的笔记",
      color: "2",
      customNode: { keep: true },
      xuegen: { kind: "note", userTag: "keep" },
    },
    {
      id: "other",
      type: "text",
      x: 6000,
      y: 0,
      width: 480,
      height: 200,
      text: "别的卡",
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title: "别的卡", covers: [], paragraphs: ["别的正文"], terms: [] },
        summary: "别的卡小结",
        source: { material: "other-book", section: "s9", title: "别处" },
        at: "2026-12-20T09:00:00.000Z",
        otherTag: "keep",
      },
    },
    { id: "g1", type: "group", x: 10, y: 10, width: 300, height: 200, label: "组", custom: "keep" },
  );
  (raw.edges as Array<Record<string, unknown>>).push({
    id: "e-user",
    fromNode: "n1",
    toNode: "other",
    label: "手动线",
    color: "4",
    customEdge: true,
    xuegen: { by: "user", userWhy: "keep" },
  });
  writeRaw(f, raw);
  return f;
}

function patchUserWhileAway(f: Fixture): void {
  patchCanvas(
    f.vault,
    f.canvasId,
    {
      setNodes: [
        { id: "n1", text: "用户新改的笔记", color: "5", xuegen: { userTag: "changed" } },
        { id: "other", x: 6500, text: "用户也改了别的卡" },
      ],
    },
    NOW,
  );
}

function expectUserCardUntouched(f: Fixture): void {
  const raw = rawOf(f);
  expect(raw.unknownTop).toEqual({ keep: true });
  expect((raw.xuegen as Record<string, unknown>).extraDoc).toBe(7);
  const nodes = raw.nodes as Array<Record<string, unknown>>;
  const note = nodes.find((node) => node.id === "n1")!;
  expect(note).toEqual({
    id: "n1",
    type: "text",
    x: 5000,
    y: 0,
    width: 340,
    height: 80,
    text: "用户新改的笔记",
    color: "5",
    customNode: { keep: true },
    xuegen: { kind: "note", userTag: "changed" },
  });
  const other = nodes.find((node) => node.id === "other")!;
  expect(other.text).toBe("用户也改了别的卡");
  expect(other.x).toBe(6500);
  expect((other.xuegen as Record<string, unknown>).otherTag).toBe("keep");
  const group = nodes.find((node) => node.id === "g1")!;
  expect(group).toEqual({ id: "g1", type: "group", x: 10, y: 10, width: 300, height: 200, label: "组", custom: "keep" });
  const edges = raw.edges as Array<Record<string, unknown>>;
  expect(edges.find((edge) => edge.id === "e-user")).toEqual({
    id: "e-user",
    fromNode: "n1",
    toNode: "other",
    label: "手动线",
    color: "4",
    customEdge: true,
    xuegen: { by: "user", userWhy: "keep" },
  });
}

describe("规则 4：后台只改自己那几张卡", () => {
  it("讲课：只加自己的卡、连线和进度，用户正在改的笔记、别的卡、不认识的字段原样", async () => {
    const f = richFixture();
    const complete = vi.fn(async () => {
      patchUserWhileAway(f);
      return firstResponse();
    });
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true, nodeId: expect.any(String) });
    expectUserCardUntouched(f);
    const raw = rawOf(f);
    const material = (raw.nodes as Array<Record<string, unknown>>).find((node) => node.id === "m1")!;
    expect((material.xuegen as Record<string, unknown>).materialExtra).toBe("keep");
    expect((material.xuegen as Record<string, unknown>).teach).toBeDefined();
    expect(material.text).toBe("# Book");
  });

  it("预写：只改讲课进度 ready，别的都没动", async () => {
    const f = richFixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(async () => {
        patchUserWhileAway(f);
        return nextResponse();
      });
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(prepared).toMatchObject({ ok: true });
    expectUserCardUntouched(f);
    expect(teachOf(f)).toMatchObject({ ready: { card: { n: 2 } } });
  });

  it("停下：模型回来只存 ready 到进度，别的都没动", async () => {
    const f = richFixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse({ plan: PLAN_THREE, card: { total: 3 } }))
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }), deps);
    patchUserWhileAway(f);
    pending.resolve(nextResponse({ n: 2, total: 3 }));
    await writing;
    expectUserCardUntouched(f);
    expect(teachOf(f)).toMatchObject({ ready: { card: { n: 2 } } });
  });

  it("审稿：只写这张卡的 review，别的都没动", async () => {
    const f = richFixture();
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1", { extraTag: "keep" })] }, NOW);
    const completeReview = vi.fn(async () => {
      patchUserWhileAway(f);
      return '{"verdict":"ok","issues":[]}';
    });
    const reply = await runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", action: "check" },
      reviewDeps(f, { completeReview }),
    );
    expect(reply).toMatchObject({ ok: true, review: { verdict: "ok" } });
    expectUserCardUntouched(f);
    const card = cardNodes(f).find((node) => node.id === "c1")!;
    expect(card.xuegen.review).toMatchObject({ verdict: "ok" });
    expect(card.xuegen.extraTag).toBe("keep");
    expect(card.text).toBe("## 第 1 张 · 定义卡\n\n正文");
  });

  it("按原书改：只换卡里的内容、小结和 review，别的都没动", async () => {
    const f = richFixture();
    const doubt = {
      verdict: "doubt",
      issues: [{ claim: "甲", book: "乙", fix: "丙" }],
      model: "review-model",
      same: false,
    };
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          lessonCardNode("c1", {
            review: doubt,
            extraTag: "keep",
            tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }],
          }),
        ],
      },
      NOW,
    );
    const completeTeach = vi.fn(async () => {
      patchUserWhileAway(f);
      return fixedResponse(["改好的正文。"]);
    });
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    const reply = await runCanvasReview(
      { type: "canvas-review", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", action: "fix" },
      reviewDeps(f, { completeTeach, completeReview }),
    );
    expect(reply.ok).toBe(true);
    expectUserCardUntouched(f);
    const card = cardNodes(f).find((node) => node.id === "c1")!;
    expect(card.text).toContain("改好的正文。");
    expect(card.xuegen.summary).toBe("改好的小结。");
    expect(card.xuegen.extraTag).toBe("keep");
    expect(card.xuegen.tries).toHaveLength(1);
  });

  it("连线：只加一条线，别的都没动", async () => {
    const f = richFixture();
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          lessonCardNode("c1", { lesson: "math/D8", source: { material: "other", section: "s0", title: "别处" } }),
          lessonCardNode("c2", { lesson: "math/D9", source: { material: "m1", section: "s1", title: "第一节" } }),
        ],
      },
      NOW,
    );
    const before = rawOf(f);
    const complete = vi.fn(async () => {
      patchUserWhileAway(f);
      return JSON.stringify({
        to: 1,
        from_quote: "旧句",
        new_quote: "新句",
        strength: 5,
        label: "有关",
        reason: "两处讲的是同一件事。",
      });
    });
    const reply = await runCanvasLink(
      { type: "canvas-link", requestId: "r1", canvasId: f.canvasId, nodeId: "c2" },
      linkDeps(f, complete),
    );
    expect(reply).toMatchObject({ ok: true, edgeId: expect.any(String) });
    expectUserCardUntouched(f);
    const raw = rawOf(f);
    expect((raw.edges as unknown[]).length).toBe((before.edges as unknown[]).length + 1);
    const beforeC1 = (before.nodes as Array<Record<string, unknown>>).find((node) => node.id === "c1")!;
    const afterC1 = (raw.nodes as Array<Record<string, unknown>>).find((node) => node.id === "c1")!;
    expect(afterC1).toEqual(beforeC1);
  });

  it("提问：只加回答卡和线，别的都没动", async () => {
    const f = richFixture();
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1")] }, NOW);
    const before = rawOf(f);
    const complete = vi.fn(async () => {
      patchUserWhileAway(f);
      return answerResponse();
    });
    const reply = await runCanvasAsk(
      { type: "canvas-ask", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", question: "为什么？" },
      askDepsFor(f, complete),
    );
    expect(reply).toMatchObject({ ok: true });
    expectUserCardUntouched(f);
    const raw = rawOf(f);
    expect((raw.nodes as unknown[]).length).toBe((before.nodes as unknown[]).length + 1);
    const beforeC1 = (before.nodes as Array<Record<string, unknown>>).find((node) => node.id === "c1")!;
    const afterC1 = (raw.nodes as Array<Record<string, unknown>>).find((node) => node.id === "c1")!;
    expect(afterC1).toEqual(beforeC1);
  });

  it("批改：只改这张卡的 tries，别的都没动", async () => {
    const f = richFixture();
    patchCanvas(f.vault, f.canvasId, { addNodes: [lessonCardNode("c1", { extraTag: "keep" })] }, NOW);
    const complete = vi.fn(async () => {
      patchUserWhileAway(f);
      return JSON.stringify({ verdict: "right", text: "抓住了关键。" });
    });
    const reply = await runCanvasGrade(
      { type: "canvas-grade", requestId: "r1", canvasId: f.canvasId, nodeId: "c1", answer: "因为定义。" },
      gradeDeps(f, complete),
    );
    expect(reply).toMatchObject({ ok: true, verdict: "right" });
    expectUserCardUntouched(f);
    const card = cardNodes(f).find((node) => node.id === "c1")!;
    expect(card.xuegen.tries).toHaveLength(1);
    expect(card.xuegen.extraTag).toBe("keep");
    expect(card.text).toBe("## 第 1 张 · 定义卡\n\n正文");
  });

  it("找资料：只读，画布文件一个字不变", async () => {
    const f = richFixture();
    const beforeUser = rawOf(f);
    patchUserWhileAway(f);
    const before = readFileSync(canvasPath(f), "utf8");
    const reply = await runCanvasFind(
      { type: "canvas-find", requestId: "r1", canvasId: f.canvasId, nodeId: "other", text: "找两篇", prefer: "auto", exclude: [] },
      {
        readDoc: (canvasId) => readCanvas(f.vault, canvasId),
        provider: {
          find: vi.fn(async () => ({
            direction: "article" as const,
            note: "先看这几篇",
            items: [{ id: "a1", kind: "article", title: "A1", url: "https://a.example/1", why: "好懂", canAdd: true }],
          })),
        },
        hasExaKey: true,
      },
    );
    expect(reply).toMatchObject({ ok: true });
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    expect(beforeUser).toBeDefined();
  });

  it("startLesson：只写 lessons 新条目和 learning，别的都没动", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { subject: "astronomy" }, NOW);
    const raw = rawOf(f);
    raw.unknownTop = { keep: true };
    (raw.xuegen as Record<string, unknown>).extraDoc = 7;
    (raw.nodes as Array<Record<string, unknown>>).push({
      id: "n1",
      type: "text",
      x: 10,
      y: 20,
      width: 340,
      height: 80,
      text: "用户笔记",
      xuegen: { kind: "note", userTag: "keep" },
    });
    writeRaw(f, raw);
    const outline: SubjectOutline = {
      subject: { id: "astronomy", title: "天文学" },
      courses: [
        {
          slug: "orbits",
          title: "轨道力学",
          book: null,
          lessons: [{ id: "D9", date: "2026-12-20", plannedDate: "2026-12-20", done: false, content: "行星轨道" }],
          overview: null,
          skips: [],
        },
      ],
      concepts: [],
    };
    const promise = startLesson(
      { id: f.canvasId, course: "orbits", lesson: "D9", today: "2026-12-22" },
      {
        now: () => NOW,
        listCanvasIds: () => [f.canvasId],
        readCanvas: (canvasId) => readCanvas(f.vault, canvasId),
        createCanvas: () => { throw new Error("not used"); },
        patchCanvas: (canvasId, patch, now) => patchCanvas(f.vault, canvasId, patch, now),
        addMaterial: async () => { throw new Error("not used"); },
        backupCanvas: () => undefined,
        removeCanvas: () => undefined,
        readConceptPage: () => "",
        findShelfFile: () => null,
        readShelfPageOffset: () => undefined,
        newId: (prefix) => `${prefix}1`,
        loadOutline: async () => {
          patchCanvas(f.vault, f.canvasId, { setNodes: [{ id: "n1", text: "加载大纲时用户改的" }] }, NOW);
          return outline;
        },
      },
    );
    const result = await promise;
    expect(result.sections).toEqual([]);
    const after = rawOf(f);
    expect(after.unknownTop).toEqual({ keep: true });
    expect((after.xuegen as Record<string, unknown>).extraDoc).toBe(7);
    const note = (after.nodes as Array<Record<string, unknown>>).find((node) => node.id === "n1")!;
    expect(note.text).toBe("加载大纲时用户改的");
    expect((note.xuegen as Record<string, unknown>).userTag).toBe("keep");
    expect((after.xuegen as Record<string, unknown>).learning).toBe("orbits/D9");
    const beforeM1 = (raw.nodes as Array<Record<string, unknown>>).find((node) => node.id === "m1")!;
    const afterM1 = (after.nodes as Array<Record<string, unknown>>).find((node) => node.id === "m1")!;
    expect(afterM1).toEqual(beforeM1);
  });

  it("收课本：只加课本资料卡，正在改的笔记和不知道的字段原样", async () => {
    const f = richFixture();
    mkdirSync(join(f.vault, "raw", "books"), { recursive: true });
    mkdirSync(join(f.vault, "wiki", "shelf"), { recursive: true });
    writeFileSync(join(f.vault, "raw", "books", "stars.md"), "# Stars\n\n第一章 星星\n", "utf8");
    writeFileSync(
      join(f.vault, "wiki", "shelf", "stars.md"),
      "---\ntitle: 星星书\nsubject: astronomy\nfile: raw/books/stars.md\n---\n\n# 星星书\n",
      "utf8",
    );
    const before = rawOf(f);
    const pending = addMaterial(
      f.vault,
      { kind: "canvas.addMaterial", id: f.canvasId, source: { shelf: "stars" }, x: -500, y: 0 },
      { now: NOW },
    );
    patchUserWhileAway(f);
    const added = await pending;
    expect(added.reused).toBe(false);
    expectUserCardUntouched(f);
    const after = rawOf(f);
    expect((after.nodes as unknown[]).length).toBe((before.nodes as unknown[]).length + 1);
    expect(
      (after.nodes as Array<Record<string, unknown>>).find((node) => node.id === added.nodeId),
    ).toMatchObject({
      x: -500,
      y: 0,
      xuegen: { kind: "material", title: "星星书", file: "raw/books/stars.md" },
    });
  });
});
