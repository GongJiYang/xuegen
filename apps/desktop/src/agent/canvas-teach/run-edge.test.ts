// @vitest-environment node
import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasTeachRequest } from "../../shared/canvas-teach.js";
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

describe("runCanvasTeach re-reads the latest canvas before writing", () => {
  it("reports when the material was deleted during the model call", async () => {
    const f = fixture();
    const complete = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { removeNodes: ["m1"] }, NOW);
      return firstResponse();
    });
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    expect(reply).toEqual({
      type: "canvas-teach-reply",
      requestId: "r1",
      ok: false,
      error: "这份资料已经不在画布上了",
    });
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes).toHaveLength(0);
    expect(doc.edges).toHaveLength(0);
  });

  it("connects from the material when the previous card was deleted during the call", async () => {
    const f = fixture();
    let previousId = "";
    const complete = vi.fn(async () => {
      if (previousId === "") return firstResponse();
      patchCanvas(f.vault, f.canvasId, { removeNodes: [previousId] }, NOW);
      return nextResponse();
    });
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    if (!first.ok) throw new Error("expected ok");
    previousId = first.nodeId ?? "";
    const second = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", action: "next" }),
      deps,
    );
    if (!second.ok) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.some((node) => node.id === previousId)).toBe(false);
    expect(doc.edges).toContainEqual(
      expect.objectContaining({
        fromNode: "m1",
        toNode: second.nodeId,
        xuegen: { by: "flow" },
      }),
    );
  });

  it("uses the material's moved position when it was dragged during the call", async () => {
    const f = fixture();
    const complete = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { setNodes: [{ id: "m1", x: 700, y: 400 }] }, NOW);
      return firstResponse();
    });
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    if (!reply.ok) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    const card = doc.nodes.find((node) => node.id === reply.nodeId);
    expect(card).toMatchObject({ x: 700 + 320 + 96, y: 400 });
  });
});

describe("runCanvasTeach prompts", () => {
  it("gives linked card full text and other card summaries but not the whole book", async () => {
    const f = fixture({
      lines: ["WHOLE_BOOK_SECRET", "SECTION_TEXT", "more section", "WHOLE_BOOK_SECRET_2"],
      section: { id: "s1", level: 1, title: "第一节", from: 2, to: 3 },
    });
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          {
            id: "linked1",
            type: "text",
            x: 2000,
            y: 0,
            width: 480,
            height: 200,
            text: "相关卡的全文 LINKED_CARD_FULL_TEXT",
            xuegen: {
              kind: "card",
              card: { n: 1, title: "相关卡", paragraphs: ["LINKED_CARD_FULL_TEXT"], terms: [] },
              summary: "相关卡小结。",
              source: { material: "other", section: "s1", title: "别处" },
              at: "2026-12-21T10:00:00.000Z",
            },
          },
          {
            id: "other1",
            type: "text",
            x: 3000,
            y: 0,
            width: 480,
            height: 200,
            text: "别的卡",
            xuegen: {
              kind: "card",
              card: { n: 1, title: "别的卡", paragraphs: ["别的正文"], terms: [] },
              summary: "别的卡小结。",
              source: { material: "other2", section: "s2", title: "别处二" },
              at: "2026-12-20T10:00:00.000Z",
            },
          },
        ],
        addEdges: [{ id: "e1", fromNode: first.nodeId, toNode: "linked1", xuegen: { by: "user" } }],
      },
      NOW,
    );
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    const prompt = complete.mock.calls[1]?.[1] as string;
    expect(prompt).toContain("LINKED_CARD_FULL_TEXT");
    expect(prompt).toContain("相关卡小结。");
    expect(prompt).toContain("别的卡小结。");
    expect(prompt).toContain("讲清定义。");
    expect(prompt).toContain("SECTION_TEXT");
    expect(prompt).not.toContain("WHOLE_BOOK_SECRET");
  });

  it("includes ai-linked card full text in the teach material", async () => {
    const f = fixture({ lines: ["line1", "line2", "line3", "line4"] });
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        addNodes: [
          {
            id: "linked-ai",
            type: "text",
            x: 2000,
            y: 0,
            width: 480,
            height: 200,
            text: "AI 连线卡全文 AI_TEACH_LINKED_FULL",
            xuegen: {
              kind: "card",
              card: { n: 1, title: "AI 连线卡", paragraphs: ["AI_TEACH_LINKED_FULL"], terms: [] },
              summary: "AI 连线小结。",
              source: { material: "other", section: "s1", title: "别处" },
              at: "2026-12-21T10:00:00.000Z",
            },
          },
        ],
        addEdges: [{ id: "e-ai", fromNode: first.nodeId, toNode: "linked-ai", xuegen: { by: "ai", why: "因为。", at: NOW } }],
      },
      NOW,
    );
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r2" }), deps);
    const prompt = complete.mock.calls[1]?.[1] as string;
    expect(prompt).toContain("AI_TEACH_LINKED_FULL");
  });

  it("applies the three canvas learning settings and strips check when think is off", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const settings = normalizeLearning({ depth: "deep", length: "short", think: false });
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete, settings }));
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const systemPrompt = complete.mock.calls[0]?.[0] as string;
    const userPrompt = complete.mock.calls[0]?.[1] as string;
    expect(systemPrompt).toContain("讲解往深里走");
    expect(systemPrompt).toContain("每节讲得精简");
    expect(systemPrompt).toContain("学习卡不带小题（不填 check）");
    expect(userPrompt).not.toContain('"check"');
    const card = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === reply.nodeId);
    expect(card?.xuegen.card).not.toHaveProperty("check");
  });

  it("returns read errors directly without retrying the model", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const deps = {
      ...makeDeps(f, { complete }),
      readSection: () => Promise.reject(new Error("这一节太长了（41 页），点里面更小的小节讲")),
    };
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), deps);
    expect(reply).toEqual({
      type: "canvas-teach-reply",
      requestId: "r1",
      ok: false,
      error: "这一节太长了（41 页），点里面更小的小节讲",
    });
    expect(complete).not.toHaveBeenCalled();
  });
});

describe("runCanvasTeach concurrency limit", () => {
  it("runs at most two model calls at once and queues the rest", async () => {
    const made = [fixture({ materialId: "m1" }), fixture({ materialId: "m2" }), fixture({ materialId: "m3" })];
    const resolvers: Array<(value: string) => void> = [];
    const complete = vi.fn(
      () =>
        new Promise<string>((resolvePromise) => {
          resolvers.push(resolvePromise);
        }),
    );
    const promises = made.map((f) =>
      runCanvasTeach(request({ canvasId: f.canvasId, materialId: f.materialId }), makeDeps(f, { complete })),
    );
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));
    resolvers[0]?.(firstResponse());
    await vi.waitFor(() => expect(resolvers).toHaveLength(3));
    resolvers[1]?.(firstResponse());
    resolvers[2]?.(firstResponse());
    const replies = await Promise.all(promises);
    expect(replies.every((reply) => reply.ok)).toBe(true);
    expect(complete).toHaveBeenCalledTimes(3);
  });
});
