// @vitest-environment node
import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDoc, CanvasDocNode, CanvasLessonEntry, CanvasNodeXuegen } from "../../shared/canvas-doc.js";
import { LESSON_TARGET, type CanvasTeachRequest } from "../../shared/canvas-teach.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { runCanvasTeach } from "./run.js";
import { firstResponse, makeDeps, nextResponse, NOW, setupFixture, type Fixture } from "./test-helpers.js";

const fixtures: Fixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});

function fixture(options: Parameters<typeof setupFixture>[0] = {}): Fixture {
  const created = setupFixture(options);
  fixtures.push(created);
  return created;
}

function lessonEntry(overrides: Partial<CanvasLessonEntry> = {}): CanvasLessonEntry {
  return {
    course: "ds",
    lesson: "D2",
    courseTitle: "数据结构与算法",
    topic: "环形队列",
    sections: [],
    missing: [],
    at: NOW,
    ...overrides,
  };
}

function addLesson(f: Fixture, key: string, overrides: Partial<CanvasLessonEntry> = {}): void {
  const slash = key.indexOf("/");
  const entry = lessonEntry({
    course: key.slice(0, slash),
    lesson: key.slice(slash + 1),
    ...overrides,
  });
  patchCanvas(f.vault, f.canvasId, { lessons: { [key]: entry } }, NOW);
}

function targetRequest(overrides: Partial<CanvasTeachRequest> & { key?: string } = {}): CanvasTeachRequest {
  const { key = "ds/D2", ...rest } = overrides;
  return {
    type: "canvas-teach",
    requestId: "r1",
    canvasId: "canvas",
    materialId: LESSON_TARGET,
    sectionId: key,
    lesson: key,
    action: "next",
    ...rest,
  };
}

function doc(f: Fixture): CanvasDoc {
  return readCanvas(f.vault, f.canvasId);
}

function lessonTeach(f: Fixture, key = "ds/D2"): unknown {
  return doc(f).xuegen.lessons?.[key]?.teach;
}

function node(id: string, x: number, y: number, width = 300, height = 80, xuegen: CanvasNodeXuegen = { kind: "note" }): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width,
    height,
    text: id,
    xuegen,
  };
}

function responseWithPage(card: Record<string, unknown> = {}, text = "这是定义。"): string {
  return JSON.stringify({
    plan: [{ title: "定义", from: 1, to: 2 }, { title: "例子", from: 3, to: 4 }],
    card: {
      n: 1,
      total: 2,
      title: "定义卡",
      covers: ["定义"],
      paragraphs: [text],
      terms: ["定义"],
      pages: { from: 1, to: 2 },
      ...card,
    },
    summary: "讲清定义。",
  });
}

describe("canvas teach by lesson topic", () => {
  it("plans and writes the first card on an empty canvas at (0,0), without pages or edge", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "ds/D2");
    const complete = vi.fn().mockResolvedValue(responseWithPage());
    const reply = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId }),
      makeDeps(f, { complete }),
    );
    expect(reply).toMatchObject({ ok: true, done: false });
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = doc(f).nodes.find((item) => item.id === reply.nodeId);
    expect(card).toMatchObject({ x: 0, y: 0, width: 480 });
    expect(card?.xuegen).toMatchObject({
      kind: "card",
      source: { material: LESSON_TARGET, section: "ds/D2", title: "环形队列" },
      lesson: "ds/D2",
    });
    expect((card?.xuegen.card as Record<string, unknown>)).not.toHaveProperty("pages");
    expect(card?.text).not.toContain("原书");
    expect(doc(f).edges).toHaveLength(0);
    expect(lessonTeach(f)).toMatchObject({
      status: "teaching",
      plan: [{ title: "定义" }, { title: "例子" }],
      cards: [reply.nodeId],
      tone: 1,
    });
  });

  it("puts the first card right of existing content, top aligned, 96 away, avoiding notes, then follows the column rule with edges", async () => {
    const f = fixture({ x: 100, y: 50 });
    addLesson(f, "ds/D2");
    patchCanvas(
      f.vault,
      f.canvasId,
      { addNodes: [node("n1", 620, -30, 300, 60), node("n2", 0, 400, 200, 100)] },
      NOW,
    );
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(targetRequest({ canvasId: f.canvasId }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    const firstDoc = doc(f);
    const firstCard = firstDoc.nodes.find((item) => item.id === first.nodeId)!;
    const maxRight = Math.max(...firstDoc.nodes.filter((item) => item.id !== first.nodeId).map((item) => item.x + item.width));
    const minTop = Math.min(...firstDoc.nodes.filter((item) => item.id !== first.nodeId).map((item) => item.y));
    expect(firstCard.x).toBe(maxRight + 96);
    expect(firstCard.y).toBe(minTop);
    expect(firstDoc.edges).toHaveLength(0);
    const second = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    if (!second.ok || second.nodeId === undefined) throw new Error("expected ok");
    const secondDoc = doc(f);
    const secondCard = secondDoc.nodes.find((item) => item.id === second.nodeId)!;
    expect(secondCard.x).toBe(firstCard.x);
    expect(secondCard.y).toBe(firstCard.y + firstCard.height + 48);
    expect(secondDoc.edges).toContainEqual(
      expect.objectContaining({
        fromNode: first.nodeId,
        toNode: second.nodeId,
        xuegen: { by: "flow" },
      }),
    );
  });

  it("drops model pages and retries once with a reason when the body invents 原书 page citations", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "ds/D2");
    const complete = vi
      .fn()
      .mockResolvedValueOnce(responseWithPage())
      .mockResolvedValueOnce(nextResponse({ card: { paragraphs: ["原书 p.12 这样说"] } }))
      .mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(targetRequest({ canvasId: f.canvasId }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    const second = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    expect(second).toMatchObject({ ok: true });
    expect(complete).toHaveBeenCalledTimes(3);
    const retryUser = complete.mock.calls[2]?.[1] as string;
    expect(retryUser).toContain("不要写页码");
    const cards = doc(f).nodes.filter((item) => item.xuegen.kind === "card");
    expect(cards).toHaveLength(2);
    expect(JSON.stringify(cards)).not.toContain("原书");
    expect(JSON.stringify(cards)).not.toContain('"pages"');
  });

  it("caps a lesson plan at 12 cards and asks for the course title, topic and existing canvas cards", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "ds/D2", { topic: "环形队列 $O(1)$" });
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          node("c9", 0, 0, 480, 200, {
            kind: "card",
            card: { n: 1, total: 1, title: "旧卡", covers: [], paragraphs: ["旧卡正文"], terms: [] },
            summary: "旧卡小结",
            source: { material: LESSON_TARGET, section: "ds/D1", title: "数组" },
            at: NOW,
          }),
        ],
      },
      NOW,
    );
    const complete = vi.fn().mockResolvedValue(responseWithPage());
    const deps = makeDeps(f, { complete, settings: normalizeLearning({}) });
    await runCanvasTeach(targetRequest({ canvasId: f.canvasId }), deps);
    const [systemPrompt, user] = complete.mock.calls[0] as [string, string];
    expect(systemPrompt).toContain("这一点我不确定");
    expect(systemPrompt).toContain("不许写页码");
    expect(systemPrompt).toContain("250–450 个汉字");
    expect(systemPrompt).not.toContain("看原书");
    expect(user).toContain("数据结构与算法");
    expect(user).toContain("环形队列 $O(1)$");
    expect(user).toContain("旧卡");
    expect(user).toContain("旧卡小结");
    expect(user).toContain("最多 12 张");
    const tooMany = Array.from({ length: 13 }, (_, index) => ({ title: `卡${index + 1}` }));
    const failing = vi.fn().mockResolvedValue(JSON.stringify({ plan: tooMany, card: { n: 1, total: 13, title: "x", covers: [], paragraphs: ["y"], terms: [] }, summary: "s" }));
    const f2 = fixture();
    patchCanvas(f2.vault, f2.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f2, "ds/D2");
    const reply = await runCanvasTeach(targetRequest({ canvasId: f2.canvasId }), makeDeps(f2, { complete: failing }));
    expect(reply).toMatchObject({ ok: false });
    if (!reply.ok) expect(reply.error).toContain("计划最多 12 张");
  });

  it("stops, prepares, stops while waiting for prepare, and releases ready without another model call", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "ds/D2");
    let resolveFirst!: (value: string) => void;
    const complete = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolvePromise) => {
            resolveFirst = resolvePromise;
          }),
      )
      .mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const writing = runCanvasTeach(targetRequest({ canvasId: f.canvasId }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    const stopped = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    expect(stopped).toMatchObject({ ok: true, done: false });
    resolveFirst(firstResponse());
    const original = await writing;
    expect(original).toMatchObject({ ok: true, done: false });
    expect(original).not.toHaveProperty("nodeId");
    expect(lessonTeach(f)).toMatchObject({
      status: "teaching",
      cards: [],
      ready: { card: { n: 1, title: "定义卡" }, summary: "讲清定义。" },
    });
    const released = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    expect(released).toMatchObject({ ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(1);
    if (!released.ok || released.nodeId === undefined) throw new Error("expected ok");
    expect(lessonTeach(f)).toMatchObject({ cards: [released.nodeId] });
    expect(lessonTeach(f)).not.toHaveProperty("ready");

    const next = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(next).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(lessonTeach(f)).toMatchObject({
      ready: { card: { n: 2, title: "例子卡" }, summary: "讲清例子。" },
    });
    const final = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r3" }),
      deps,
    );
    expect(final).toMatchObject({ ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(lessonTeach(f)).toMatchObject({ status: "done" });
  });

  it("stops while next is waiting on prepare, keeps ready, and releases it later without another model call", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "ds/D2");
    let releasePrepare!: (value: string) => void;
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolvePromise) => {
            releasePrepare = resolvePromise;
          }),
      );
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(targetRequest({ canvasId: f.canvasId }), deps);
    if (!first.ok) throw new Error("expected ok");
    const preparing = runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    const waiting = runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    const stopped = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    expect(stopped).toMatchObject({ ok: true, done: false });
    releasePrepare(nextResponse());
    expect(await preparing).toMatchObject({ ok: true, done: false });
    expect(await waiting).toMatchObject({ ok: true, done: false });
    expect(await waiting).not.toHaveProperty("nodeId");
    expect(doc(f).nodes.filter((item) => item.xuegen.kind === "card")).toHaveLength(1);
    expect(lessonTeach(f)).toMatchObject({
      ready: { card: { n: 2, title: "例子卡" }, summary: "讲清例子。" },
    });
    const released = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r3" }),
      deps,
    );
    expect(released).toMatchObject({ ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("uses courseTitle from the stored lesson entry and supports L03, 第 3 讲 and formulas in the topic", async () => {
    const f = fixture();
    patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
    addLesson(f, "alg/L03", { lesson: "L03", courseTitle: "算法", topic: "递推 $a_n = a_{n-1} + 1$" });
    addLesson(f, "alg/第 3 讲", { lesson: "第 3 讲", courseTitle: "算法", topic: "归纳" });
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const deps = makeDeps(f, { complete });
    const a = await runCanvasTeach(targetRequest({ canvasId: f.canvasId, key: "alg/L03" }), deps);
    const b = await runCanvasTeach(
      targetRequest({ canvasId: f.canvasId, requestId: "r2", key: "alg/第 3 讲" }),
      deps,
    );
    expect(a).toMatchObject({ ok: true });
    expect(b).toMatchObject({ ok: true });
    expect(complete.mock.calls[0]?.[1]).toContain("递推 $a_n = a_{n-1} + 1$");
    expect(complete.mock.calls[1]?.[1]).toContain("归纳");
    const cards = doc(f).nodes.filter((item) => item.xuegen.kind === "card");
    expect(cards.map((item) => item.xuegen.lesson).sort()).toEqual(["alg/L03", "alg/第 3 讲"].sort());
  });
});
