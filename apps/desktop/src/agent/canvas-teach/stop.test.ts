// @vitest-environment node
import { existsSync, readFileSync, rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasTeachRequest } from "../../shared/canvas-teach.js";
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
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function canvasPath(f: Fixture): string {
  return `${f.vault}/wiki/canvases/${f.canvasId}.canvas`;
}

function cardNodes(f: Fixture) {
  return readCanvas(f.vault, f.canvasId).nodes.filter((node) => node.xuegen.kind === "card");
}

function teachOf(f: Fixture): Record<string, unknown> {
  const material = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === "m1");
  return material?.xuegen.teach as Record<string, unknown>;
}

describe("runCanvasTeach stop", () => {
  it("stops the first card, stores it in ready, and releases it on the next request without another model call", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi.fn(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    const stopped = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    expect(stopped).toEqual({ type: "canvas-teach-reply", requestId: "s1", ok: true, done: false });
    expect(cardNodes(f)).toHaveLength(0);
    pending.resolve(firstResponse());
    const original = await writing;
    expect(original).toEqual({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(cardNodes(f)).toHaveLength(0);
    expect(teachOf(f)).toMatchObject({
      s1: {
        status: "teaching",
        plan: [
          { title: "定义", from: 1, to: 2 },
          { title: "例子", from: 3, to: 4 },
        ],
        cards: [],
        ready: { card: { n: 1, title: "定义卡" }, summary: "讲清定义。" },
      },
    });
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    expect(released).toMatchObject({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: false });
    if (!released.ok) throw new Error("expected ok");
    expect(released.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(1);
    const cards = cardNodes(f);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.xuegen.card).toMatchObject({ n: 1, title: "定义卡" });
    expect(teachOf(f)).toMatchObject({ s1: { status: "teaching", cards: [released.nodeId] } });
    expect(teachOf(f).s1).not.toHaveProperty("ready");
  });

  it("stops the second card and keeps the first card untouched", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    const stopped = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    expect(stopped).toEqual({ type: "canvas-teach-reply", requestId: "s1", ok: true, done: false });
    expect(cardNodes(f)).toHaveLength(1);
    pending.resolve(nextResponse());
    const original = await writing;
    expect(original).toEqual({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: false });
    expect(cardNodes(f)).toHaveLength(1);
    expect(teachOf(f)).toMatchObject({
      s1: {
        cards: [first.nodeId],
        ready: { card: { n: 2, title: "例子卡" }, summary: "讲清例子。" },
      },
    });
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r3" }),
      deps,
    );
    expect(released).toMatchObject({ ok: true, done: true });
    if (!released.ok || released.nodeId === undefined) throw new Error("expected ok");
    expect(complete).toHaveBeenCalledTimes(2);
    expect(cardNodes(f)).toHaveLength(2);
    expect(teachOf(f)).toMatchObject({
      s1: { status: "done", cards: [first.nodeId, released.nodeId] },
    });
  });

  it("cancels stop when next arrives before the model returns", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi.fn(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const first = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    const stopped = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    expect(stopped).toMatchObject({ ok: true, done: false });
    const second = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    pending.resolve(firstResponse());
    const [firstReply, secondReply] = await Promise.all([first, second]);
    expect(firstReply).toMatchObject({ ok: true, done: false });
    expect(secondReply).toMatchObject({ ok: true, done: false });
    if (!secondReply.ok) throw new Error("expected ok");
    expect(secondReply.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(1);
    const cards = cardNodes(f);
    expect(cards).toHaveLength(1);
    expect(teachOf(f).s1).not.toHaveProperty("ready");
  });

  it("does nothing and leaves the file alone when nothing is writing", async () => {
    const f = fixture();
    const deps = makeDeps(f, { complete: vi.fn() });
    const before = readFileSync(canvasPath(f), "utf8");
    const first = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    const second = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s2", action: "stop" }),
      deps,
    );
    expect(first).toEqual({ type: "canvas-teach-reply", requestId: "s1", ok: true, done: false });
    expect(second).toEqual({ type: "canvas-teach-reply", requestId: "s2", ok: true, done: false });
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
  });

  it("does nothing while prepare is running and keeps stop quiet when prepare finishes", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    const before = readFileSync(canvasPath(f), "utf8");
    const preparing = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    const firstStop = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    const secondStop = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s2", action: "stop" }),
      deps,
    );
    expect(firstStop).toEqual({ type: "canvas-teach-reply", requestId: "s1", ok: true, done: false });
    expect(secondStop).toEqual({ type: "canvas-teach-reply", requestId: "s2", ok: true, done: false });
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    pending.resolve(nextResponse());
    const prepared = await preparing;
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(teachOf(f)).toMatchObject({
      s1: { ready: { card: { n: 2, title: "例子卡" } } },
    });
  });

  it.each([false, true])("stops a next that waits for a running prepare (next again: %s)", async (again) => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    const preparing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    const waiting = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }), deps);
    const retry = again ? runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r3" }), deps) : null;
    pending.resolve(nextResponse());
    await preparing;
    const stopped = await waiting;
    if (retry === null) {
      expect(stopped).toEqual({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: false });
      expect(cardNodes(f)).toHaveLength(1);
      expect(teachOf(f)).toMatchObject({ s1: { ready: { card: { n: 2 } } } });
      await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r4" }), deps);
    } else {
      expect(await retry).toMatchObject({ ok: true, nodeId: expect.any(String) });
    }
    expect(cardNodes(f)).toHaveLength(2);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("stays stopped across repeated stop requests", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi.fn(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    const first = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    const second = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s2", action: "stop" }),
      deps,
    );
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    pending.resolve(firstResponse());
    const original = await writing;
    expect(original).toEqual({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(cardNodes(f)).toHaveLength(0);
    expect(teachOf(f)).toMatchObject({
      s1: { cards: [], ready: { card: { n: 1, title: "定义卡" } } },
    });
  });

  it("does not report a bad model output after stop and rewrites on the next request", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockImplementationOnce(() => pending.promise)
      .mockResolvedValueOnce("not json")
      .mockResolvedValueOnce(firstResponse());
    const deps = makeDeps(f, { complete });
    const before = readFileSync(canvasPath(f), "utf8");
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    pending.resolve("not json");
    const original = await writing;
    expect(original).toEqual({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    expect(complete).toHaveBeenCalledTimes(2);
    const retried = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    expect(retried).toMatchObject({ ok: true, done: false });
    if (!retried.ok) throw new Error("expected ok");
    expect(retried.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(3);
    expect(cardNodes(f)).toHaveLength(1);
  });

  it("quietly finishes when the section, material or canvas disappears after stop", async () => {
    for (const removed of ["section", "material", "canvas"] as const) {
      const f = fixture();
      const pending = deferred<string>();
      const complete = vi.fn(() => pending.promise);
      const deps = makeDeps(f, { complete });
      const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
      await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
      await runCanvasTeach(
        request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
        deps,
      );
      if (removed === "section") {
        patchCanvas(f.vault, f.canvasId, { setNodes: [{ id: "m1", xuegen: { sections: [] } }] }, NOW);
      } else if (removed === "material") {
        patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
      } else {
        rmSync(canvasPath(f));
      }
      const before = removed === "canvas" ? null : readFileSync(canvasPath(f), "utf8");
      pending.resolve(firstResponse());
      const original = await writing;
      expect(original, removed).toEqual({
        type: "canvas-teach-reply",
        requestId: "r1",
        ok: true,
        done: false,
      });
      if (before === null) expect(existsSync(canvasPath(f))).toBe(false);
      else expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    }
  });

  it("keeps edits and moves of other cards made while stopped", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
    await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    patchCanvas(
      f.vault,
      f.canvasId,
      { setNodes: [{ id: first.nodeId, x: 2000, y: 1500, text: "用户改过的字" }] },
      NOW,
    );
    pending.resolve(nextResponse());
    const original = await writing;
    expect(original).toEqual({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: false });
    const stoppedDoc = readCanvas(f.vault, f.canvasId);
    const edited = stoppedDoc.nodes.find((node) => node.id === first.nodeId);
    expect(edited).toMatchObject({ x: 2000, y: 1500, text: "用户改过的字" });
    expect(cardNodes(f)).toHaveLength(1);
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r3" }),
      deps,
    );
    if (!released.ok || released.nodeId === undefined) throw new Error("expected ok");
    const finalDoc = readCanvas(f.vault, f.canvasId);
    expect(finalDoc.nodes.find((node) => node.id === first.nodeId)).toMatchObject({
      x: 2000,
      y: 1500,
      text: "用户改过的字",
    });
    expect(finalDoc.nodes.some((node) => node.id === released.nodeId)).toBe(true);
    expect(cardNodes(f)).toHaveLength(2);
  });

  it("stops one section while another section writing at the same time still releases its card", async () => {
    const f = fixture();
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        setNodes: [
          {
            id: "m1",
            xuegen: {
              sections: [
                { id: "s1", level: 1, title: "第一节", from: 1, to: 2 },
                { id: "s2", level: 1, title: "第二节", from: 3, to: 4 },
              ],
            },
          },
        ],
      },
      NOW,
    );
    const resolvers: Record<string, (value: string) => void> = {};
    const complete = vi.fn(
      (_systemPrompt: string, user: string) =>
        new Promise<string>((resolvePromise) => {
          if (user.includes("「第一节」")) resolvers.first = resolvePromise;
          else resolvers.second = resolvePromise;
        }),
    );
    const deps = makeDeps(f, { complete });
    const first = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r1", sectionId: "s1" }),
      deps,
    );
    const second = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", sectionId: "s2" }),
      deps,
    );
    await vi.waitFor(() =>
      expect(resolvers.first).toBeTypeOf("function"),
    );
    await vi.waitFor(() =>
      expect(resolvers.second).toBeTypeOf("function"),
    );
    await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "stop1", sectionId: "s1", action: "stop" }),
      deps,
    );
    resolvers.first?.(firstResponse());
    resolvers.second?.(firstResponse());
    const [stoppedReply, otherReply] = await Promise.all([first, second]);
    expect(stoppedReply).toEqual({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    expect(otherReply).toMatchObject({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: false });
    if (!otherReply.ok) throw new Error("expected ok");
    expect(otherReply.nodeId).toBeTruthy();
    const doc = readCanvas(f.vault, f.canvasId);
    const cards = doc.nodes.filter((node) => node.xuegen.kind === "card");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.xuegen.source).toMatchObject({ section: "s2" });
    const teach = teachOf(f);
    expect(teach.s1).toMatchObject({
      cards: [],
      ready: { card: { n: 1, title: "定义卡" } },
    });
    expect(teach.s2).toMatchObject({ cards: [otherReply.nodeId] });
  });

  it("leaves a stopped first card's ready alone when prepare and next arrive", async () => {
    const f = fixture();
    const pending = deferred<string>();
    const complete = vi.fn(() => pending.promise);
    const deps = makeDeps(f, { complete });
    const writing = runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "s1", action: "stop" }),
      deps,
    );
    pending.resolve(firstResponse());
    await writing;
    const before = readFileSync(canvasPath(f), "utf8");
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(readFileSync(canvasPath(f), "utf8")).toBe(before);
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2" }),
      deps,
    );
    expect(released).toMatchObject({ ok: true, done: false });
    if (!released.ok) throw new Error("expected ok");
    expect(released.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(cardNodes(f)).toHaveLength(1);
  });
});
