// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode } from "../../shared/canvas-doc.js";
import type { CanvasLinkRequest } from "../../shared/canvas-link.js";
import { LESSON_TARGET } from "../../shared/canvas-teach.js";
import { normalizeLearning, type LearningSettings } from "../../shared/learning-flow/settings.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import type { CanvasLinkDeps } from "./deps.js";
import { runCanvasLink } from "./run.js";

const NOW = "2026-12-22T10:00:00.000Z";
const bases: string[] = [];

afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

interface Fixture {
  base: string;
  home: string;
  vault: string;
  canvasId: string;
}

function cardNode(id: string, material: string, section: string, at: string): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text: `卡 ${id} 的正文`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `卡${id}`, paragraphs: [`正文${id}`], terms: [] },
      summary: `小结${id}`,
      source: { material, section, title: `小节${section}` },
      at,
    },
  };
}

function setup(nodes?: CanvasDocNode[]): Fixture {
  const base = mkdtempSync(join(tmpdir(), "xuegen-link-run-"));
  bases.push(base);
  const home = join(base, "home");
  const vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  const canvas = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: NOW }, home);
  patchCanvas(
    vault,
    canvas.id,
    {
      addNodes: nodes ?? [
        cardNode("old", "m2", "s2", "2026-12-20T10:00:00.000Z"),
        cardNode("new", "m1", "s1", NOW),
      ],
    },
    NOW,
  );
  return { base, home, vault, canvasId: canvas.id };
}

function makeDeps(
  f: Fixture,
  complete: (systemPrompt: string, user: string) => Promise<string>,
  settings: LearningSettings = normalizeLearning({}),
): CanvasLinkDeps {
  let nextId = 1;
  return {
    readDoc: (canvasId) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    complete,
    settings: () => settings,
    now: () => NOW,
    newId: (prefix) => `${prefix}${nextId++}`,
  };
}

function request(f: Fixture, overrides: Partial<CanvasLinkRequest> = {}): CanvasLinkRequest {
  return {
    type: "canvas-link",
    requestId: "r1",
    canvasId: f.canvasId,
    nodeId: "new",
    ...overrides,
  };
}

function linkResponse(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    to: 1,
    from_quote: "旧句",
    new_quote: "新句",
    strength: 5,
    label: "反过来的流",
    reason: "前面讲 A，现在讲 B，正好对上。",
    ...overrides,
  });
}

describe("runCanvasLink", () => {
  it("writes an ai edge with label, color, why and at", async () => {
    const f = setup();
    const complete = vi.fn().mockResolvedValue(linkResponse());
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    expect(complete).toHaveBeenCalledTimes(1);
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.edges).toContainEqual({
      id: "e1",
      fromNode: "old",
      toNode: "new",
      label: "反过来的流",
      color: "6",
      xuegen: { by: "ai", why: "前面讲 A，现在讲 B，正好对上。", at: NOW },
    });
  });

  it("does nothing without calling the model when the link plugin is off", async () => {
    const f = setup();
    patchCanvas(f.vault, f.canvasId, { plugins: { link: false } }, NOW);
    const complete = vi.fn();
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).not.toHaveBeenCalled();
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("does not write when the link plugin is turned off during the model call", async () => {
    const f = setup();
    const complete = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { plugins: { link: false } }, NOW);
      return linkResponse();
    });
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("type note without plugins does nothing without calling the model; type book links as before", async () => {
    const note = setup();
    patchCanvas(note.vault, note.canvasId, { type: "note" }, NOW);
    const noteComplete = vi.fn();
    const noteReply = await runCanvasLink(request(note), makeDeps(note, noteComplete));
    expect(noteReply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(noteComplete).not.toHaveBeenCalled();
    expect(readCanvas(note.vault, note.canvasId).edges).toEqual([]);

    const book = setup();
    patchCanvas(book.vault, book.canvasId, { type: "book" }, NOW);
    const bookComplete = vi.fn().mockResolvedValue(linkResponse());
    const bookReply = await runCanvasLink(request(book), makeDeps(book, bookComplete));
    expect(bookReply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    expect(bookComplete).toHaveBeenCalledTimes(1);
  });

  it("does nothing without calling the model when autoLink is off", async () => {
    const f = setup();
    const complete = vi.fn();
    const reply = await runCanvasLink(request(f), makeDeps(f, complete, normalizeLearning({ autoLink: false })));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).not.toHaveBeenCalled();
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("does nothing without calling the model for a missing or non-card node", async () => {
    const f = setup();
    const complete = vi.fn();
    expect((await runCanvasLink(request(f, { nodeId: "nope" }), makeDeps(f, complete))).ok).toBe(true);
    const withNote = setup([
      cardNode("old", "m2", "s2", "2026-12-20T10:00:00.000Z"),
      { id: "note", type: "text", x: 0, y: 0, width: 100, height: 60, text: "x", xuegen: { kind: "note" } },
    ]);
    expect((await runCanvasLink(request(withNote, { nodeId: "note" }), makeDeps(withNote, complete))).ok).toBe(true);
    expect(complete).not.toHaveBeenCalled();
  });

  it("does nothing without calling the model when there are no candidates", async () => {
    const f = setup([
      cardNode("same", "m1", "s1", "2026-12-20T10:00:00.000Z"),
      cardNode("new", "m1", "s1", NOW),
    ]);
    const complete = vi.fn();
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).not.toHaveBeenCalled();
  });

  it("does nothing without calling the model when the prompt has no cards left", async () => {
    const first = cardNode("old1", "m2", "s2", "2026-12-20T10:00:00.000Z");
    const second = cardNode("old2", "m3", "s3", "2026-12-21T10:00:00.000Z");
    const f = setup([
      { ...first, text: "甲".repeat(20000), xuegen: { ...first.xuegen, summary: "旧".repeat(30000) } },
      { ...second, text: "乙".repeat(20000), xuegen: { ...second.xuegen, summary: "新".repeat(30000) } },
      cardNode("new", "m1", "s1", NOW),
    ]);
    const complete = vi.fn();
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).not.toHaveBeenCalled();
  });

  it("links to the earliest card numbered 1 when file order is reversed", async () => {
    const f = setup([
      cardNode("late", "m2", "s2", "2026-12-21T10:00:00.000Z"),
      cardNode("early", "m3", "s3", "2026-12-20T10:00:00.000Z"),
      cardNode("new", "m1", "s1", NOW),
    ]);
    const complete = vi.fn().mockResolvedValue(linkResponse({ to: 1 }));
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.edges[0]?.fromNode).toBe("early");
    expect(doc.edges[0]?.toNode).toBe("new");
  });

  it("links to the first remaining card numbered 1 after the oldest is dropped", async () => {
    const dropped = cardNode("old", "m2", "s2", "2026-12-20T10:00:00.000Z");
    const mid = cardNode("mid", "m3", "s3", "2026-12-21T10:00:00.000Z");
    const f = setup([
      { ...dropped, text: "甲".repeat(20000), xuegen: { ...dropped.xuegen, summary: "旧".repeat(30000) } },
      { ...mid, text: "乙".repeat(5000) },
      cardNode("new", "m1", "s1", NOW),
    ]);
    const complete = vi.fn().mockResolvedValue(linkResponse({ to: 1 }));
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.edges[0]?.fromNode).toBe("mid");
    expect(doc.edges[0]?.toNode).toBe("new");
  });

  it("returns edgeId null without writing when the model says no link", async () => {
    const f = setup();
    const complete = vi.fn().mockResolvedValue(JSON.stringify({ to: null }));
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("does not retry a weak strength and does not write", async () => {
    const f = setup();
    const complete = vi.fn().mockResolvedValue(linkResponse({ strength: 4 }));
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("retries invalid output once and fails without writing", async () => {
    const f = setup();
    const complete = vi.fn().mockResolvedValue("bad");
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({
      type: "canvas-link-reply",
      requestId: "r1",
      ok: false,
      error: expect.stringContaining("没连出来："),
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("accepts a banned reason after the retry still mentions the new card", async () => {
    const f = setup();
    const complete = vi.fn().mockResolvedValue(linkResponse({ reason: "新卡和它有关。" }));
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    expect(complete).toHaveBeenCalledTimes(2);
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.edges[0]?.xuegen.why).toBe("新卡和它有关。");
  });

  it("does not write when either card disappeared during the model call", async () => {
    const f = setup();
    const complete = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { removeNodes: ["old"] }, NOW);
      return linkResponse();
    });
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    expect(readCanvas(f.vault, f.canvasId).edges).toEqual([]);
  });

  it("does not write when the old card is no longer a candidate after re-reading", async () => {
    const f = setup();
    const complete = vi.fn(async () => {
      patchCanvas(
        f.vault,
        f.canvasId,
        { addEdges: [{ id: "u1", fromNode: "new", toNode: "old", xuegen: { by: "user" } }] },
        NOW,
      );
      return linkResponse();
    });
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: null });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.edges).toHaveLength(1);
    expect(doc.edges[0]?.xuegen.by).toBe("user");
  });

  it("links cards taught by lesson topic without a material node", async () => {
    const old = cardNode("old", LESSON_TARGET, "ds/D1", "2026-12-20T10:00:00.000Z");
    old.xuegen.source = { material: LESSON_TARGET, section: "ds/D1", title: "数组" };
    const fresh = cardNode("new", LESSON_TARGET, "ds/D2", NOW);
    fresh.xuegen.source = { material: LESSON_TARGET, section: "ds/D2", title: "环形队列" };
    const f = setup([old, fresh]);
    const complete = vi.fn().mockResolvedValue(linkResponse());
    const reply = await runCanvasLink(request(f), makeDeps(f, complete));
    expect(reply).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: true, edgeId: "e1" });
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("数组");
  });

  it("runs only one link request at a time", async () => {
    const first = setup();
    const second = setup();
    const resolvers: Array<(value: string) => void> = [];
    const complete = vi.fn(
      () =>
        new Promise<string>((resolvePromise) => {
          resolvers.push(resolvePromise);
        }),
    );
    const firstPromise = runCanvasLink(request(first), makeDeps(first, complete));
    const secondPromise = runCanvasLink(request(second, { requestId: "r2" }), makeDeps(second, complete));
    await vi.waitFor(() => expect(resolvers).toHaveLength(1));
    expect(complete).toHaveBeenCalledTimes(1);
    resolvers[0]?.(linkResponse());
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[1]?.(JSON.stringify({ to: null }));
    const replies = await Promise.all([firstPromise, secondPromise]);
    expect(replies[0]).toMatchObject({ ok: true, edgeId: "e1" });
    expect(replies[1]).toMatchObject({ ok: true, edgeId: null });
  });

  it("keeps going after a failed link request", async () => {
    const first = setup();
    const second = setup();
    let calls = 0;
    const complete = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return JSON.stringify({ to: null });
    });
    const replies = await Promise.all([
      runCanvasLink(request(first), makeDeps(first, complete)),
      runCanvasLink(request(second, { requestId: "r2" }), makeDeps(second, complete)),
    ]);
    expect(replies[0]).toEqual({ type: "canvas-link-reply", requestId: "r1", ok: false, error: "boom" });
    expect(replies[1]).toEqual({ type: "canvas-link-reply", requestId: "r2", ok: true, edgeId: null });
  });
});
