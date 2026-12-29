// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { emptyCanvasDoc, type CanvasDoc } from "../../shared/canvas-doc.js";
import type { CanvasFindRequest } from "../../shared/canvas-find.js";
import { LESSON_TARGET } from "../../shared/canvas-teach.js";
import type { CanvasFindDeps } from "./deps.js";
import type { FindInput, FindProvider } from "./provider.js";
import { runCanvasFind } from "./run.js";

const NOW = "2026-12-22T10:00:00.000Z";

function docOf(): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "C", subject: null, now: NOW });
  return {
    ...doc,
    nodes: [
      {
        id: "c1",
        type: "text",
        x: 0,
        y: 0,
        width: 480,
        height: 200,
        text: "闭包的正文",
        xuegen: {
          kind: "card",
          card: { n: 1, total: 1, title: "闭包", paragraphs: ["闭包的正文"], terms: [] },
          summary: "小结",
          source: { material: "m1", section: "s1", title: "第一节" },
          at: NOW,
        },
      },
      {
        id: "m1",
        type: "text",
        x: 0,
        y: 0,
        width: 320,
        height: 200,
        text: "资料",
        xuegen: { kind: "material", format: "md", title: "书", file: "raw/a.md", status: "ready", sections: [] },
      },
      {
        id: "n1",
        type: "link",
        x: 0,
        y: 0,
        width: 200,
        height: 100,
        url: "https://example.com/x",
        xuegen: { kind: "note" },
      },
    ],
  };
}

function request(overrides: Partial<CanvasFindRequest> = {}): CanvasFindRequest {
  return {
    type: "canvas-find",
    requestId: "r1",
    canvasId: "2026-12-22-01",
    nodeId: "c1",
    text: "再找两篇好懂的",
    prefer: "auto",
    exclude: ["https://old.example/1"],
    ...overrides,
  };
}

function providerOf(output: unknown, onInput?: (input: FindInput) => void): FindProvider {
  return {
    find: vi.fn(async (input: FindInput) => {
      onInput?.(input);
      return output as never;
    }),
  };
}

function depsOf(overrides: Partial<CanvasFindDeps> = {}): CanvasFindDeps {
  return {
    readDoc: () => docOf(),
    provider: null,
    hasExaKey: false,
    ...overrides,
  };
}

describe("runCanvasFind", () => {
  it("fails when the canvas is missing or the node is gone", async () => {
    const missing = await runCanvasFind(
      request(),
      depsOf({ readDoc: () => { throw new Error("找不到画布。"); } }),
    );
    expect(missing).toEqual({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: false,
      code: "failed",
      error: "找不到画布。",
    });
    const noNode = await runCanvasFind(request({ nodeId: "gone" }), depsOf());
    expect(noNode).toMatchObject({ ok: false, code: "failed" });
    expect(noNode.ok === false && noNode.error).toContain("找不到");
  });

  it("answers no-key without Exa key and not-ready with it when no provider exists", async () => {
    const noKey = await runCanvasFind(request(), depsOf());
    expect(noKey).toMatchObject({ type: "canvas-find-reply", ok: false, code: "no-key" });
    expect(noKey.ok === false && noKey.error).toContain("Exa");
    const notReady = await runCanvasFind(request(), depsOf({ hasExaKey: true }));
    expect(notReady).toMatchObject({ type: "canvas-find-reply", ok: false, code: "not-ready" });
    expect(notReady.ok === false && notReady.error.length).toBeGreaterThan(0);
  });

  it("passes card context and cleans provider items", async () => {
    const seen: FindInput[] = [];
    const reply = await runCanvasFind(
      request(),
      depsOf({
        provider: providerOf(
          {
            direction: "article",
            note: "先看这几篇",
            items: [
              { id: "a1", kind: "article", title: "A1", url: "https://a.example/1", why: "好懂", canAdd: true },
              { id: "a2", kind: "article", title: "", url: "https://a.example/2", why: "没标题", canAdd: true },
            ],
          },
          (input) => {
            seen.push(input);
          },
        ),
      }),
    );
    expect(reply).toEqual({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: true,
      direction: "article",
      note: "先看这几篇",
      items: [
        { id: "a1", kind: "article", title: "A1", url: "https://a.example/1", why: "好懂", canAdd: true },
      ],
    });
    expect(seen[0]).toMatchObject({
      title: "闭包",
      body: "闭包的正文",
      text: "再找两篇好懂的",
      prefer: "auto",
      exclude: ["https://old.example/1"],
    });
    expect(seen[0]?.onCanvas).toEqual([
      { nodeId: "c1", title: "闭包" },
      { nodeId: "m1", title: "书", file: "raw/a.md" },
      { nodeId: "n1", title: "卡片", url: "https://example.com/x" },
    ]);
  });

  it("finds material from a lesson-topic card without a material node", async () => {
    const doc = docOf();
    doc.nodes = doc.nodes
      .filter((node) => node.id !== "m1")
      .map((node) =>
        node.id === "c1"
          ? { ...node, xuegen: { ...node.xuegen, source: { material: LESSON_TARGET, section: "ds/D2", title: "环形队列" } } }
          : node,
      );
    const seen: FindInput[] = [];
    const reply = await runCanvasFind(
      request(),
      depsOf({
        readDoc: () => doc,
        provider: providerOf({ direction: "article", note: "", items: [] }, (input) => {
          seen.push(input);
        }),
      }),
    );
    expect(reply).toMatchObject({ ok: true });
    expect(seen[0]).toMatchObject({ title: "闭包", body: "闭包的正文" });
    expect(seen[0]?.onCanvas?.map((item) => item.title)).toEqual(["闭包", "卡片"]);
  });

  it("returns ok with empty items and allows nodeId null with text", async () => {
    const reply = await runCanvasFind(
      request({ nodeId: null, text: "什么是群论" }),
      depsOf({ provider: providerOf({ direction: "paper", note: "", items: [] }) }),
    );
    expect(reply).toEqual({
      type: "canvas-find-reply",
      requestId: "r1",
      ok: true,
      direction: "paper",
      note: "",
      items: [],
    });
  });

  it("turns provider errors into failed without leaking the key", async () => {
    const secret = "exa-secret-123456";
    const provider: FindProvider = {
      find: async () => {
        throw new Error(`搜索失败：${secret}`);
      },
    };
    const reply = await runCanvasFind(
      request(),
      depsOf({ provider, hasExaKey: true, exaKey: secret }),
    );
    expect(reply.ok).toBe(false);
    if (reply.ok === false) {
      expect(reply.code).toBe("failed");
      expect(reply.error).toContain("没找到资料");
      expect(reply.error).not.toContain(secret);
    }
  });
});
