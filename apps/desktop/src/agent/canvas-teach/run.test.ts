// @vitest-environment node
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasTeachRequest } from "../../shared/canvas-teach.js";
import type { RunExecFile } from "../tools/run-script.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { runCanvasTeach } from "./run.js";
import { NOW, firstResponse, makeDeps, nextResponse, setupFixture, type Fixture } from "./test-helpers.js";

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

describe("runCanvasTeach next", () => {
  it("plans and writes the first card in one call, with node fields and a flow edge", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const reply = await runCanvasTeach(
      request({ canvasId: f.canvasId }),
      makeDeps(f, { complete }),
    );
    expect(reply).toMatchObject({ type: "canvas-teach-reply", requestId: "r1", ok: true, done: false });
    if (!reply.ok) throw new Error("expected ok");
    expect(reply.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(1);
    const doc = readCanvas(f.vault, f.canvasId);
    const material = doc.nodes.find((node) => node.id === "m1");
    expect(material?.xuegen.teach).toEqual({
      s1: {
        status: "teaching",
        plan: [
          { title: "定义", from: 1, to: 2 },
          { title: "例子", from: 3, to: 4 },
        ],
        cards: [reply.nodeId],
        tone: 1,
      },
    });
    const card = doc.nodes.find((node) => node.id === reply.nodeId);
    expect(card).toMatchObject({
      type: "text",
      x: 516,
      y: 50,
      width: 480,
    });
    expect(card?.xuegen).toMatchObject({
      kind: "card",
      card: {
        n: 1,
        total: 2,
        title: "定义卡",
        covers: ["定义"],
        paragraphs: ["这是定义。"],
        check: "想一想？",
        terms: ["定义"],
        pages: { from: 1, to: 2 },
      },
      summary: "讲清定义。",
      source: { material: "m1", section: "s1", title: "第一节" },
      at: "2026-12-22T10:00:00.000Z",
    });
    expect(card?.text).toContain("定义卡");
    expect(card?.text).toContain("这是定义。");
    expect(card?.text).toContain("想一想：想一想？");
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]).toMatchObject({
      fromNode: "m1",
      toNode: reply.nodeId,
      xuegen: { by: "flow" },
    });
  });

  it("writes printed page labels into new cards while keeping PDF pages in card data and never saving pageOffset", async () => {
    const f = fixture();
    mkdirSync(`${f.vault}/wiki/shelf`, { recursive: true });
    writeFileSync(
      `${f.vault}/wiki/shelf/epp.md`,
      ["---", "kind: book", "file: raw/books/epp.pdf", "page_offset: 23", "---", ""].join("\n"),
      "utf8",
    );
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        setNodes: [
          {
            id: "m1",
            xuegen: {
              format: "pdf",
              file: "raw/books/epp.pdf",
              shelf: "epp",
              pages: 282,
              sections: [{ id: "s1", level: 1, title: "第一章", from: 281, to: 282 }],
            },
          },
        ],
      },
      "2026-12-22T10:00:00.000Z",
    );
    const exec: RunExecFile = (_cmd, _args, _opts, callback) => callback(null, "p281\fp282\f", "");
    const complete = vi.fn().mockResolvedValue(
      firstResponse({ plan: [{ title: "定义", from: 281, to: 282 }], card: { total: 1, pages: { from: 281, to: 282 } } }),
    );
    const reply = await runCanvasTeach(
      request({ canvasId: f.canvasId }),
      makeDeps(f, { complete, exec }),
    );
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === reply.nodeId)!;
    expect(card.text).toContain("原书 pp.258–259");
    expect(card.text).not.toContain("281");
    expect((card.xuegen.card as Record<string, unknown>).pages).toEqual({ from: 281, to: 282 });
    expect(readFileSync(`${f.vault}/wiki/canvases/${f.canvasId}.canvas`, "utf8")).not.toContain("pageOffset");
  });

  it("releases a prepared card without calling the model and then reports done", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    if (!first.ok) throw new Error("expected ok");
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(2);
    const before = readCanvas(f.vault, f.canvasId);
    expect(before.nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(1);
    const material = before.nodes.find((node) => node.id === "m1");
    expect(material?.xuegen.teach).toMatchObject({
      s1: { ready: { card: { n: 2, title: "例子卡" }, summary: "讲清例子。" } },
    });
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", action: "next" }),
      deps,
    );
    expect(released).toMatchObject({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: true });
    if (!released.ok) throw new Error("expected ok");
    expect(complete).toHaveBeenCalledTimes(2);
    const after = readCanvas(f.vault, f.canvasId);
    const cards = after.nodes.filter((node) => node.xuegen.kind === "card");
    expect(cards).toHaveLength(2);
    const second = cards.find((node) => node.id === released.nodeId);
    const firstCard = cards.find((node) => node.id === first.nodeId);
    expect(second?.y).toBe((firstCard?.y ?? 0) + (firstCard?.height ?? 0) + 48);
    expect(after.edges).toContainEqual(
      expect.objectContaining({
        fromNode: first.nodeId,
        toNode: released.nodeId,
        xuegen: { by: "flow" },
      }),
    );
    const teach = after.nodes.find((node) => node.id === "m1")?.xuegen.teach as Record<string, unknown>;
    expect(teach.s1).toMatchObject({ status: "done", cards: [first.nodeId, released.nodeId] });
    expect(teach.s1).not.toHaveProperty("ready");
    const again = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r3", action: "next" }),
      deps,
    );
    expect(again).toEqual({ type: "canvas-teach-reply", requestId: "r3", ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("teach 关着时 prepare 成功返回、不调模型、不改画布、不带 nodeId", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    patchCanvas(f.vault, f.canvasId, { plugins: { teach: false } }, "2026-12-22T10:00:00.000Z");
    const canvasPath = `${f.vault}/wiki/canvases/${f.canvasId}.canvas`;
    const before = readFileSync(canvasPath, "utf8");
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(prepared).not.toHaveProperty("nodeId");
    expect(complete).toHaveBeenCalledTimes(1);
    expect(readFileSync(canvasPath, "utf8")).toBe(before);
  });

  it("type note without plugins prepare does not call the model; type book prepare works as before", async () => {
    const note = fixture();
    patchCanvas(note.vault, note.canvasId, { type: "note" }, NOW);
    const noteComplete = vi.fn();
    const noteReply = await runCanvasTeach(
      request({ canvasId: note.canvasId, requestId: "p1", action: "prepare" }),
      makeDeps(note, { complete: noteComplete }),
    );
    expect(noteReply).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(noteComplete).not.toHaveBeenCalled();

    const book = fixture();
    patchCanvas(book.vault, book.canvasId, { type: "book" }, NOW);
    const bookComplete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const bookDeps = makeDeps(book, { complete: bookComplete });
    await runCanvasTeach(request({ canvasId: book.canvasId }), bookDeps);
    const prepared = await runCanvasTeach(
      request({ canvasId: book.canvasId, requestId: "p1", action: "prepare" }),
      bookDeps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(bookComplete).toHaveBeenCalledTimes(2);
  });

  it("预备途中关掉讲课，模型回来后照样存进 ready，再打开直接能用", async () => {
    const f = fixture();
    let releaseSecond!: (value: string) => void;
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolvePromise) => {
            releaseSecond = resolvePromise;
          }),
      );
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    const preparePromise = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    await vi.waitFor(() => expect(releaseSecond).toBeTypeOf("function"));
    patchCanvas(f.vault, f.canvasId, { plugins: { teach: false } }, "2026-12-22T10:00:00.000Z");
    releaseSecond(nextResponse());
    const prepared = await preparePromise;
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(2);
    const material = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === "m1");
    expect(material?.xuegen.teach).toMatchObject({
      s1: { ready: { card: { n: 2, title: "例子卡" }, summary: "讲清例子。" } },
    });
    patchCanvas(f.vault, f.canvasId, { plugins: { teach: true } }, "2026-12-22T10:00:00.000Z");
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", action: "next" }),
      deps,
    );
    expect(released).toMatchObject({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(readCanvas(f.vault, f.canvasId).nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(2);
  });

  it("teach 关着时不清掉已存的 ready", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    patchCanvas(f.vault, f.canvasId, { plugins: { teach: false } }, "2026-12-22T10:00:00.000Z");
    const canvasPath = `${f.vault}/wiki/canvases/${f.canvasId}.canvas`;
    const before = readFileSync(canvasPath, "utf8");
    const again = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p2", action: "prepare" }),
      deps,
    );
    expect(again).toEqual({ type: "canvas-teach-reply", requestId: "p2", ok: true, done: false });
    expect(again).not.toHaveProperty("nodeId");
    expect(complete).toHaveBeenCalledTimes(2);
    expect(readFileSync(canvasPath, "utf8")).toBe(before);
    const material = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === "m1");
    expect(material?.xuegen.teach).toMatchObject({
      s1: { ready: { card: { n: 2, title: "例子卡" } } },
    });
  });

  it("teach 关着时 next 照常讲完", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    patchCanvas(f.vault, f.canvasId, { plugins: { teach: false } }, "2026-12-22T10:00:00.000Z");
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", action: "next" }),
      deps,
    );
    expect(released).toMatchObject({ type: "canvas-teach-reply", requestId: "r2", ok: true, done: true });
    if (!released.ok) throw new Error("expected ok");
    expect(released.nodeId).toBeTruthy();
    expect(complete).toHaveBeenCalledTimes(2);
    expect(readCanvas(f.vault, f.canvasId).nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(2);
  });

  it("prepare and next arriving together ask the model only once", async () => {
    const f = fixture();
    let releaseSecond!: (value: string) => void;
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolvePromise) => {
            releaseSecond = resolvePromise;
          }),
      );
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    const preparePromise = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    const nextPromise = runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", action: "next" }),
      deps,
    );
    await vi.waitFor(() => expect(releaseSecond).toBeTypeOf("function"));
    releaseSecond(nextResponse());
    const [prepared, released] = await Promise.all([preparePromise, nextPromise]);
    expect(prepared.ok).toBe(true);
    expect(released).toMatchObject({ ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(2);
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(2);
    const teach = doc.nodes.find((node) => node.id === "m1")?.xuegen.teach as Record<string, unknown>;
    expect(teach.s1).toMatchObject({ status: "done" });
    expect(teach.s1).not.toHaveProperty("ready");
  });

  it("prepare does nothing before teaching starts and when already done", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(
      firstResponse({ plan: [{ title: "定义", from: 1, to: 4 }], card: { total: 1 } }),
    );
    const deps = makeDeps(f, { complete });
    const early = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p0", action: "prepare" }),
      deps,
    );
    expect(early).toEqual({ type: "canvas-teach-reply", requestId: "p0", ok: true, done: false });
    expect(complete).not.toHaveBeenCalled();
    const done = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    expect(done).toMatchObject({ ok: true, done: true });
    const after = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(after).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: true });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("retries once on bad output and writes nothing after two failures", async () => {
    const f = fixture();
    const before = readFileSync(`${f.vault}/wiki/canvases/${f.canvasId}.canvas`, "utf8");
    const complete = vi.fn().mockResolvedValue("not json");
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: false, error: expect.stringContaining("没写出来：") });
    expect(complete).toHaveBeenCalledTimes(2);
    const after = readFileSync(`${f.vault}/wiki/canvases/${f.canvasId}.canvas`, "utf8");
    expect(after).toBe(before);
  });

  it("retries with the failure reason and succeeds on the second response", async () => {
    const f = fixture();
    const complete = vi
      .fn()
      .mockResolvedValueOnce(JSON.stringify({ plan: [], card: {}, summary: "" }))
      .mockResolvedValueOnce(firstResponse());
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]?.[1]).toContain("上一次的输出有问题：");
  });

  it("retries once with a length reason when a card is too long", async () => {
    const f = fixture();
    const long = firstResponse({ card: { paragraphs: ["字".repeat(351), "字".repeat(210)] } });
    const complete = vi.fn().mockResolvedValueOnce(long).mockResolvedValueOnce(firstResponse());
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]?.[1]).toContain("现在 561 字，压到 450 字以内；一张卡只讲一件事");
  });

  it("keeps the shorter of the two cards after a length retry", async () => {
    const f = fixture();
    const long = firstResponse({ card: { paragraphs: ["字".repeat(561)] } });
    const shorter = firstResponse({ card: { paragraphs: ["字".repeat(450)] } });
    const complete = vi.fn().mockResolvedValueOnce(long).mockResolvedValueOnce(shorter);
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toMatchObject({ ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(2);
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === reply.nodeId);
    const paragraphs = (card?.xuegen.card as { paragraphs: string[] }).paragraphs;
    expect(paragraphs.join("")).toHaveLength(450);

    const f2 = fixture();
    const longerSecond = firstResponse({ card: { paragraphs: ["字".repeat(700)] } });
    const shorterFirst = firstResponse({ card: { paragraphs: ["字".repeat(561)] } });
    const complete2 = vi.fn().mockResolvedValueOnce(shorterFirst).mockResolvedValueOnce(longerSecond);
    const reply2 = await runCanvasTeach(request({ canvasId: f2.canvasId }), makeDeps(f2, { complete: complete2 }));
    expect(reply2).toMatchObject({ ok: true, done: false });
    if (!reply2.ok || reply2.nodeId === undefined) throw new Error("expected ok");
    const card2 = readCanvas(f2.vault, f2.canvasId).nodes.find((node) => node.id === reply2.nodeId);
    const paragraphs2 = (card2?.xuegen.card as { paragraphs: string[] }).paragraphs;
    expect(paragraphs2.join("")).toHaveLength(561);
  });

  it("also keeps the shorter card for prepare and accepts a still-too-long second try", async () => {
    const f = fixture();
    const long = nextResponse({ card: { paragraphs: ["字".repeat(561)] } });
    const shorter = nextResponse({ card: { paragraphs: ["字".repeat(450)] } });
    const complete = vi
      .fn()
      .mockResolvedValueOnce(firstResponse())
      .mockResolvedValueOnce(long)
      .mockResolvedValueOnce(shorter);
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare" }),
      deps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    expect(complete).toHaveBeenCalledTimes(3);
    expect(complete.mock.calls[2]?.[1]).toContain("现在 561 字");
    const before = readCanvas(f.vault, f.canvasId);
    const material = before.nodes.find((node) => node.id === "m1");
    const ready = (material?.xuegen.teach as { s1: { ready: { card: { paragraphs: string[] } } } }).s1.ready;
    expect(ready.card.paragraphs.join("")).toHaveLength(450);

    const f2 = fixture();
    const complete2 = vi.fn().mockResolvedValue(firstResponse({ card: { paragraphs: ["字".repeat(561)] } }));
    const reply = await runCanvasTeach(request({ canvasId: f2.canvasId }), makeDeps(f2, { complete: complete2 }));
    expect(reply).toMatchObject({ ok: true, done: false });
    expect(complete2).toHaveBeenCalledTimes(2);
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = readCanvas(f2.vault, f2.canvasId).nodes.find((node) => node.id === reply.nodeId);
    expect(((card?.xuegen.card as { paragraphs: string[] }).paragraphs).join("")).toHaveLength(561);
  });
});
