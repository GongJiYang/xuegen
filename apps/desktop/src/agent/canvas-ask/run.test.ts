// @vitest-environment node
import { readFileSync, rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasAskRequest } from "../../shared/canvas-ask.js";
import type { CanvasDocNode } from "../../shared/canvas-doc.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { runCanvasAsk } from "./run.js";
import { answerResponse, makeAskDeps, NOW, setupAskFixture, type AskFixture } from "./test-helpers.js";

const fixtures: AskFixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});
function fixture(options: Parameters<typeof setupAskFixture>[0] = {}): AskFixture {
  const created = setupAskFixture(options);
  fixtures.push(created);
  return created;
}
function request(
  f: AskFixture,
  overrides: Partial<Omit<CanvasAskRequest, "quote">> & { quote?: string | undefined } = {},
): CanvasAskRequest {
  const { quote, ...rest } = overrides;
  return {
    type: "canvas-ask",
    requestId: "r1",
    canvasId: f.canvasId,
    nodeId: f.cardId,
    question: "为什么？",
    ...(quote === undefined ? { quote: "原文一句" } : { quote }),
    ...rest,
  };
}

describe("runCanvasAsk", () => {
  it("builds the lesson card context with pages ±1, other cards, linked cards and prior Q&A", async () => {
    const extra: CanvasDocNode[] = [
      {
        id: "c2",
        type: "text" as const,
        x: 2000,
        y: 0,
        width: 480,
        height: 200,
        text: "## 别的卡\n\nOTHER_BODY",
        xuegen: {
          kind: "card",
          card: { n: 2, title: "别的卡", paragraphs: ["OTHER_BODY"], covers: [], terms: [] },
          summary: "别的卡小结。",
          source: { material: "m1", section: "s1", title: "第一节" },
          at: NOW,
        },
      },
      {
        id: "linked1",
        type: "text" as const,
        x: 3000,
        y: 0,
        width: 480,
        height: 200,
        text: "相关卡全文 LINKED_FULL",
        xuegen: {
          kind: "card",
          card: { n: 1, title: "相关卡", paragraphs: ["LINKED_FULL"], covers: [], terms: [] },
          summary: "相关小结。",
          source: { material: "other", section: "s9", title: "别处" },
          at: NOW,
        },
      },
      ...Array.from({ length: 5 }, (_, index) => ({
        id: `old${index}`,
        type: "text" as const,
        x: 4000 + index,
        y: 0,
        width: 340,
        height: 100,
        text: `旧问答${index}`,
        xuegen: {
          kind: "answer" as const,
          answer: { question: `旧问${index}`, title: `旧答${index}`, paragraphs: [`旧答正文${index}`] },
          summary: `旧答小结${index}`,
          source: { node: "c1", material: "m1", section: "s1" },
          at: `2026-12-2${index}T10:00:00.000Z`,
        },
      })),
    ];
    const f = fixture({
      extraNodes: extra,
      edges: [{ id: "e-link", fromNode: "c1", toNode: "linked1", xuegen: { by: "user" } }],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const settings = normalizeLearning({ depth: "deep", length: "short", think: false });
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete, settings }));
    expect(reply).toMatchObject({ type: "canvas-ask-reply", requestId: "r1", ok: true });
    const [systemPrompt, user] = complete.mock.calls[0] as [string, string];
    expect(systemPrompt).toContain("读者正在画布上看一张讲书的卡片");
    expect(systemPrompt).toContain("讲解往深里走");
    expect(systemPrompt).not.toContain("每节讲得精简");
    expect(systemPrompt).not.toContain("学习卡不带小题");
    expect(user).toContain("资料《Book》");
    expect(user).toContain("第一节");
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("【第 1 行】");
    expect(user).toContain("L3");
    expect(user).not.toContain("L4");
    expect(user).not.toContain("L5");
    expect(user).toContain("别的卡小结。");
    expect(user).toContain("LINKED_FULL");
    expect(user).toContain("旧问4");
    expect(user).not.toContain("旧问0");
    expect(user).toContain("读者选中的这句话：原文一句");
    expect(user).toContain("为什么？");
  });

  it("includes ai-linked card full text in the ask material", async () => {
    const f = fixture({
      extraNodes: [
        {
          id: "linked-ai",
          type: "text" as const,
          x: 3000,
          y: 0,
          width: 480,
          height: 200,
          text: "AI 连线卡全文 AI_LINKED_FULL",
          xuegen: {
            kind: "card",
            card: { n: 1, title: "AI 连线卡", paragraphs: ["AI_LINKED_FULL"], covers: [], terms: [] },
            summary: "AI 连线小结。",
            source: { material: "other", section: "s9", title: "别处" },
            at: NOW,
          },
        },
      ],
      edges: [{ id: "e-ai", fromNode: "c1", toNode: "linked-ai", xuegen: { by: "ai", why: "因为。", at: NOW } }],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("AI_LINKED_FULL");
  });

  it("writes an answer node with tone, summary, source and a flow edge", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    if (!reply.ok) throw new Error("expected ok");
    expect(reply.nodeId).toBeTruthy();
    const doc = readCanvas(f.vault, f.canvasId);
    const node = doc.nodes.find((item) => item.id === reply.nodeId);
    expect(node).toMatchObject({
      type: "text",
      width: 340,
      x: 516 + 480 + 48,
      y: 50,
      xuegen: {
        kind: "answer",
        answer: {
          question: "为什么？",
          quote: "原文一句",
          title: "因为定义",
          paragraphs: ["第一段回答。", "第二段回答。"],
        },
        summary: "回答小结。",
        source: { node: "c1", material: "m1", section: "s1" },
        tone: 3,
        at: NOW,
      },
    });
    expect(node?.text).toContain("为什么？");
    expect(node?.text).toContain("原文一句");
    expect(doc.edges).toContainEqual(
      expect.objectContaining({ fromNode: "c1", toNode: reply.nodeId, xuegen: { by: "flow" } }),
    );
  });

  it("retries once on bad output and writes nothing after two failures", async () => {
    const f = fixture();
    const before = readFileSync(`${f.vault}/wiki/canvases/${f.canvasId}.canvas`, "utf8");
    const complete = vi.fn().mockResolvedValue("not json");
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    expect(reply).toEqual({
      type: "canvas-ask-reply",
      requestId: "r1",
      ok: false,
      error: expect.stringContaining("没答出来："),
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]?.[1]).toContain("上一次的输出有问题：");
    const after = readFileSync(`${f.vault}/wiki/canvases/${f.canvasId}.canvas`, "utf8");
    expect(after).toBe(before);
  });

  it("still writes without an edge when the asked card was deleted during the model call", async () => {
    const f = fixture();
    const complete = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { removeNodes: [f.cardId] }, NOW);
      return answerResponse();
    });
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    if (!reply.ok) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    const node = doc.nodes.find((item) => item.id === reply.nodeId);
    expect(node?.xuegen.source).toEqual({ node: "c1", material: "m1", section: "s1" });
    expect(doc.edges.some((edge) => edge.fromNode === f.cardId || edge.toNode === f.cardId)).toBe(false);
  });

  it("asks about a note with linked card full text and no original", async () => {
    const f = fixture({
      extraNodes: [
        {
          id: "n1",
          type: "text",
          x: 2000,
          y: 0,
          width: 340,
          height: 100,
          text: "笔记全文 NOTE_FULL",
          xuegen: { kind: "note" },
        },
      ],
      edges: [{ id: "e-note", fromNode: "c1", toNode: "n1", xuegen: { by: "flow" } }],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f, { nodeId: "n1", quote: undefined }), makeAskDeps(f, { complete }));
    expect(reply.ok).toBe(true);
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("NOTE_FULL");
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("这次没有原文");
    if (!reply.ok) return;
    const node = readCanvas(f.vault, f.canvasId).nodes.find((item) => item.id === reply.nodeId);
    expect(node?.xuegen.source).toEqual({ node: "n1" });
  });

  it("asks about a material with its directory and taught cards but no original", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f, { nodeId: f.materialId, quote: undefined }), makeAskDeps(f, { complete }));
    expect(reply.ok).toBe(true);
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("Book");
    expect(user).toContain("第一节");
    expect(user).toContain("定义卡");
    expect(user).toContain("讲清定义。");
    expect(user).toContain("这次没有原文");
    expect(user).not.toContain("CARD_FULL");
  });

  it("asks the whole canvas with recent card titles and summaries", async () => {
    const f = fixture();
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f, { nodeId: null, quote: undefined }), makeAskDeps(f, { complete }));
    expect(reply.ok).toBe(true);
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("画布题");
    expect(user).toContain("定义卡");
    expect(user).toContain("讲清定义。");
    expect(user).toContain("这次没有原文");
  });

  it("gives the root card and the answer thread when asking an answer card", async () => {
    const f = fixture({
      extraNodes: [
        {
          id: "a1",
          type: "text",
          x: 1044,
          y: 50,
          width: 340,
          height: 200,
          text: "## 第一答\n\nA1_BODY",
          xuegen: {
            kind: "answer",
            answer: { question: "第一问", title: "第一答", paragraphs: ["A1_BODY"] },
            summary: "第一答小结",
            source: { node: "c1", material: "m1", section: "s1" },
            at: NOW,
          },
        },
      ],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(
      request(f, { nodeId: "a1", question: "追问" }),
      makeAskDeps(f, { complete }),
    );
    if (!reply.ok) throw new Error("expected ok");
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("第一问");
    expect(user).toContain("A1_BODY");
    expect(user).toContain("这一串问答");
    const node = readCanvas(f.vault, f.canvasId).nodes.find((item) => item.id === reply.nodeId);
    expect(node).toMatchObject({ x: 1044, y: 50 + 200 + 32 });
  });

  it("writes vertical push moves with y in the same patch as the new answer", async () => {
    const f = fixture({
      extraNodes: [
        {
          id: "a1",
          type: "text",
          x: 1044,
          y: 50,
          width: 340,
          height: 200,
          text: "## 第一答\n\nA1",
          xuegen: {
            kind: "answer",
            answer: { question: "第一问", title: "第一答", paragraphs: ["A1"] },
            summary: "第一答小结",
            source: { node: "c1" },
            at: NOW,
          },
        },
        {
          id: "n1",
          type: "text",
          x: 1044,
          y: 300,
          width: 340,
          height: 80,
          text: "下面的笔记",
          xuegen: { kind: "note" },
        },
      ],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    if (!reply.ok) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    const node = doc.nodes.find((item) => item.id === reply.nodeId);
    expect(node).toMatchObject({ x: 1044, y: 282 });
    expect(doc.nodes.find((item) => item.id === "n1")?.y).toBe(548);
  });

  it("moves the right column in the same patch when the answer column is inserted", async () => {
    const f = fixture({
      extraNodes: [
        {
          id: "c2",
          type: "text",
          x: 1092,
          y: 50,
          width: 480,
          height: 200,
          text: "## 第二列\n\nCOL2",
          xuegen: {
            kind: "card",
            card: { n: 4, title: "第二列", paragraphs: ["COL2"], covers: [], terms: [] },
            summary: "第二列小结。",
            source: { material: "m1", section: "s1", title: "第一节" },
            moved: true,
            at: NOW,
          },
        },
      ],
    });
    const complete = vi.fn().mockResolvedValue(answerResponse());
    const reply = await runCanvasAsk(request(f), makeAskDeps(f, { complete }));
    if (!reply.ok) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.find((node) => node.id === "c2")?.x).toBe(1432);
    expect(doc.nodes.find((node) => node.id === "c2")?.xuegen.moved).toBe(true);
    expect(doc.nodes.find((node) => node.id === reply.nodeId)?.x).toBe(1044);
  });
});
