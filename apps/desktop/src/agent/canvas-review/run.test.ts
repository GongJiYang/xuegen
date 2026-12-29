// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode } from "../../shared/canvas-doc.js";
import type { CanvasReviewRequest } from "../../shared/canvas-review.js";
import type { LessonReview } from "../../shared/lesson-calls.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { readSectionText } from "../canvas/read-section.js";
import type { CanvasReviewDeps } from "./deps.js";
import { runCanvasReview } from "./run.js";

const NOW = "2026-12-22T10:00:00.000Z";
const bases: string[] = [];

afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

interface Fixture {
  base: string;
  vault: string;
  canvasId: string;
}

function materialNode(teach: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id: "m1",
    type: "text",
    x: 0,
    y: 0,
    width: 320,
    height: 200,
    text: "# Book",
    xuegen: {
      kind: "material",
      format: "md",
      title: "Book",
      file: "raw/articles/a.md",
      status: "ready",
      sections: [{ id: "s1", level: 1, title: "第一节", from: 1, to: 4 }],
      teach,
    },
  };
}

function cardNode(over: Omit<Partial<CanvasDocNode>, "xuegen"> & { xuegen?: Record<string, unknown> } = {}): CanvasDocNode {
  const xuegen = {
    kind: "card",
    card: {
      n: 1,
      total: 2,
      title: "定义卡",
      covers: ["定义"],
      paragraphs: ["这是定义。"],
      check: "为什么？",
      terms: ["定义"],
    },
    summary: "讲清定义。",
    source: { material: "m1", section: "s1", title: "第一节" },
    at: "2026-12-22T09:00:00.000Z",
    lesson: "math/D9",
    ...(over.xuegen ?? {}),
  } as unknown as CanvasDocNode["xuegen"];
  return {
    id: "c1",
    type: "text",
    x: 480,
    y: 50,
    width: 480,
    height: 200,
    text: "## 第 1 张 · 定义卡\n\n这是定义。\n\n想一想：为什么？",
    ...over,
    xuegen,
  };
}

function setup(options: {
  lines?: string[];
  nodes?: CanvasDocNode[];
  extra?: Record<string, unknown>;
} = {}): Fixture {
  const base = mkdtempSync(join(tmpdir(), "xuegen-review-run-"));
  bases.push(base);
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  const lines = options.lines ?? ["line1", "line2", "line3", "line4"];
  writeFileSync(join(vault, "raw", "articles", "a.md"), lines.join("\n"), "utf8");
  const canvas = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: NOW }, join(base, "home"));
  patchCanvas(
    vault,
    canvas.id,
    { addNodes: options.nodes ?? [materialNode(), cardNode()] },
    NOW,
  );
  return { base, vault, canvasId: canvas.id };
}

function makeDeps(
  f: Fixture,
  options: {
    completeReview?: (systemPrompt: string, user: string) => Promise<string>;
    completeTeach?: (systemPrompt: string, user: string) => Promise<string>;
    readSection?: CanvasReviewDeps["readSection"];
  } = {},
): CanvasReviewDeps {
  return {
    readDoc: (canvasId) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    readSection:
      options.readSection ??
      ((material, section, range) => readSectionText(f.vault, material, section, range)),
    completeReview: options.completeReview ?? (() => Promise.resolve('{"verdict":"ok","issues":[]}')),
    reviewModel: { id: "review-model", same: false },
    completeTeach: options.completeTeach ?? (() => Promise.resolve("{}")),
    settings: () => normalizeLearning({}),
    now: () => NOW,
  };
}

function request(over: Partial<CanvasReviewRequest> = {}): CanvasReviewRequest {
  return {
    type: "canvas-review",
    requestId: "r1",
    canvasId: "canvas",
    nodeId: "c1",
    action: "check",
    ...over,
  };
}

function cardOf(f: Fixture, id = "c1"): CanvasDocNode | undefined {
  return readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === id);
}

describe("canvas review check", () => {
  it("reads the card range around its pages, reviews and writes xuegen.review", async () => {
    const f = setup({
      nodes: [
        materialNode({ s1: { status: "teaching", plan: [{ title: "定义", from: 2, to: 2 }], cards: ["c1"] } }),
        cardNode({
          xuegen: {
            card: {
              n: 1,
              total: 2,
              title: "定义卡",
              covers: ["定义"],
              paragraphs: ["这是定义。"],
              terms: ["定义"],
              pages: { from: 2, to: 2 },
            },
          },
        }),
      ],
    });
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    const reply = await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    expect(reply).toMatchObject({ type: "canvas-review-reply", requestId: "r1", ok: true });
    expect(completeReview).toHaveBeenCalledTimes(1);
    const user = completeReview.mock.calls[0]?.[1] as string;
    expect(user).toContain("这是定义。");
    expect(user).toContain("line1");
    expect(user).toContain("line2");
    expect(user).toContain("line3");
    expect(user).not.toContain("line4");
    const node = cardOf(f);
    expect(node?.xuegen.review).toMatchObject({
      verdict: "ok",
      issues: [],
      model: "review-model",
      same: false,
    });
  });

  it("uses the plan item range when the card has no pages, then the whole section", async () => {
    const f = setup({
      nodes: [
        materialNode({ s1: { status: "teaching", plan: [{ title: "定义", from: 2, to: 2 }], cards: ["c1"] } }),
        cardNode({
          xuegen: {
            card: { n: 1, total: 2, title: "定义卡", covers: [], paragraphs: ["正文"], terms: [] },
          },
        }),
      ],
    });
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    const user = completeReview.mock.calls[0]?.[1] as string;
    expect(user).toContain("line1");
    expect(user).not.toContain("line4");

    const whole = setup({
      nodes: [
        materialNode({ s1: { status: "teaching", plan: [{ title: "定义" }], cards: ["c1"] } }),
        cardNode({
          xuegen: {
            card: { n: 1, total: 2, title: "定义卡", covers: [], paragraphs: ["正文"], terms: [] },
          },
        }),
      ],
    });
    const completeWhole = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    await runCanvasReview(request({ canvasId: whole.canvasId }), makeDeps(whole, { completeReview: completeWhole }));
    const wholeUser = completeWhole.mock.calls[0]?.[1] as string;
    expect(wholeUser).toContain("line4");
  });

  it("returns existing review without calling the model", async () => {
    const existing: LessonReview = {
      verdict: "doubt",
      issues: [{ claim: "甲", book: "乙", fix: "丙" }],
      model: "old",
      same: true,
    };
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: existing } })] });
    const completeReview = vi.fn();
    const reply = await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    expect(reply).toMatchObject({ ok: true, review: existing });
    expect(completeReview).not.toHaveBeenCalled();
  });

  it("treats malformed review as absent and preserves it when skipped", async () => {
    const bad = { verdict: "doubt", issues: "nope" };
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: bad } })] });
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    expect(completeReview).toHaveBeenCalledTimes(1);
    expect(cardOf(f)?.xuegen.review).toMatchObject({ verdict: "ok" });
  });

  it("stores unchecked with the reason when reading the source fails", async () => {
    const f = setup();
    const completeReview = vi.fn();
    const reply = await runCanvasReview(
      request({ canvasId: f.canvasId }),
      makeDeps(f, {
        completeReview,
        readSection: () => Promise.reject(new Error("读不了这个 PDF")),
      }),
    );
    expect(reply).toMatchObject({ ok: true });
    if (reply.ok) expect(reply.review).toMatchObject({ verdict: "unchecked", reason: "读不了这个 PDF" });
    expect(completeReview).not.toHaveBeenCalled();
    expect(cardOf(f)?.xuegen.review).toMatchObject({
      verdict: "unchecked",
      reason: "读不了这个 PDF",
    });
  });

  it("does not write when the card is deleted or changed during review", async () => {
    const f = setup();
    const completeReview = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { removeNodes: ["c1"] }, NOW);
      return '{"verdict":"doubt","issues":[{"claim":"甲","book":"乙","fix":"丙"}]}';
    });
    const reply = await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    expect(reply.ok).toBe(true);
    expect(cardOf(f)).toBeUndefined();

    const changed = setup();
    const completeChanged = vi.fn(async () => {
      const doc = readCanvas(changed.vault, changed.canvasId);
      const node = doc.nodes.find((item) => item.id === "c1");
      if (node !== undefined) {
        patchCanvas(
          changed.vault,
          changed.canvasId,
          { setNodes: [{ id: "c1", text: "换过了", xuegen: { card: { n: 1, total: 2, title: "换卡", covers: [], paragraphs: ["换过的正文"], terms: [] } } }] },
          NOW,
        );
      }
      return '{"verdict":"ok","issues":[]}';
    });
    await runCanvasReview(
      request({ canvasId: changed.canvasId }),
      makeDeps(changed, { completeReview: completeChanged }),
    );
    expect(cardOf(changed)?.xuegen.review).toBeUndefined();
  });

  it("keeps position, color and tries when writing the review", async () => {
    const f = setup({
      nodes: [
        materialNode(),
        cardNode({
          x: 555,
          y: 333,
          color: "3",
          xuegen: {
            tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }],
          },
        }),
      ],
    });
    const completeReview = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { setNodes: [{ id: "c1", x: 777, y: 222, color: "4" }] }, NOW);
      return '{"verdict":"ok","issues":[]}';
    });
    await runCanvasReview(request({ canvasId: f.canvasId }), makeDeps(f, { completeReview }));
    const node = cardOf(f);
    expect(node).toMatchObject({ x: 777, y: 222, color: "4" });
    expect(node?.xuegen.tries).toHaveLength(1);
    expect(node?.xuegen.review).toMatchObject({ verdict: "ok" });
  });

  it("ignores cards without xuegen.lesson or without a real material", async () => {
    const noLesson = setup({
      nodes: [
        materialNode(),
        cardNode({ xuegen: { lesson: undefined } }),
      ],
    });
    const completeReview = vi.fn();
    await runCanvasReview(request({ canvasId: noLesson.canvasId }), makeDeps(noLesson, { completeReview }));
    expect(completeReview).not.toHaveBeenCalled();
    expect(cardOf(noLesson)?.xuegen.review).toBeUndefined();

    const noBook = setup({
      nodes: [
        cardNode({
          xuegen: {
            lesson: "math/D9",
            source: { material: "@lesson", section: "math/D9", title: "主题" },
          },
        }),
      ],
    });
    await runCanvasReview(request({ canvasId: noBook.canvasId }), makeDeps(noBook, { completeReview }));
    expect(completeReview).not.toHaveBeenCalled();
    expect(cardOf(noBook)?.xuegen.review).toBeUndefined();
  });
});

describe("canvas review keep", () => {
  it("stores kept: true and does not call the model", async () => {
    const existing: LessonReview = {
      verdict: "doubt",
      issues: [{ claim: "甲", book: "乙", fix: "丙" }],
      model: "m",
      same: false,
    };
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: existing } })] });
    const completeReview = vi.fn();
    const reply = await runCanvasReview(
      request({ canvasId: f.canvasId, action: "keep" }),
      makeDeps(f, { completeReview }),
    );
    expect(completeReview).not.toHaveBeenCalled();
    expect(reply).toMatchObject({ ok: true, review: { ...existing, kept: true } });
    expect(cardOf(f)?.xuegen.review).toEqual({ ...existing, kept: true });
  });
});

describe("canvas review fix", () => {
  const doubt: LessonReview = {
    verdict: "doubt",
    issues: [{ claim: "上下限可以不同", book: "同一组上下限", fix: "都改成 m、n" }],
    model: "review-model",
    same: false,
  };

  function fixedResponse(over: Record<string, unknown> = {}): string {
    return JSON.stringify({
      card: {
        n: 1,
        total: 2,
        title: "定义卡",
        covers: ["定义"],
        paragraphs: ["改好的正文。"],
        check: "为什么？",
        terms: ["定义"],
        ...over,
      },
      summary: "改好的小结。",
    });
  }

  it("rewrites card/text/summary, rechecks once, preserves covers/terms and other fields, and returns before", async () => {
    const f = setup({
      nodes: [
        materialNode({ s1: { status: "teaching", plan: [{ title: "定义", from: 1, to: 2 }], cards: ["c1"] } }),
        cardNode({
          xuegen: {
            review: doubt,
            tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }],
            extra: "keep",
          },
        }),
      ],
    });
    patchCanvas(
      f.vault,
      f.canvasId,
      { setEdges: [], addEdges: [{ id: "e1", fromNode: "m1", toNode: "c1", xuegen: { by: "flow" } }] },
      NOW,
    );
    const completeTeach = vi.fn().mockResolvedValue(fixedResponse());
    const completeReview = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    const reply = await runCanvasReview(
      request({ canvasId: f.canvasId, action: "fix" }),
      makeDeps(f, { completeReview, completeTeach }),
    );
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.before).toMatchObject({
      card: expect.objectContaining({ title: "定义卡" }),
      review: doubt,
    });
    expect(completeTeach).toHaveBeenCalledTimes(1);
    expect(completeTeach.mock.calls[0]?.[0]).toContain("你在给一个第一次学这些内容的人讲书");
    expect(completeTeach.mock.calls[0]?.[0]).toContain("只输出 JSON");
    expect(completeReview).toHaveBeenCalledTimes(1);
    const doc = readCanvas(f.vault, f.canvasId);
    const node = doc.nodes.find((item) => item.id === "c1")!;
    expect(node.text).toContain("改好的正文。");
    expect(node.xuegen.card).toMatchObject({
      n: 1,
      total: 2,
      title: "定义卡",
      covers: ["定义"],
      terms: ["定义"],
      paragraphs: ["改好的正文。"],
    });
    expect(node.xuegen.summary).toBe("改好的小结。");
    expect(node.xuegen.tries).toHaveLength(1);
    expect(node.xuegen.extra).toBe("keep");
    expect(node.xuegen.review).toMatchObject({ verdict: "ok" });
    expect(doc.edges).toHaveLength(1);
  });

  it("writes printed page labels when fixing a PDF card", async () => {
    const f = setup({
      nodes: [
        materialNode(),
        cardNode({
          xuegen: {
            review: doubt,
            card: {
              n: 1,
              total: 2,
              title: "定义卡",
              covers: ["定义"],
              paragraphs: ["看了第 281 页。"],
              terms: ["定义"],
              pages: { from: 281, to: 282 },
            },
          },
        }),
      ],
    });
    mkdirSync(join(f.vault, "wiki", "shelf"), { recursive: true });
    writeFileSync(
      join(f.vault, "wiki", "shelf", "epp.md"),
      ["---", "kind: book", "file: raw/books/b.pdf", "page_offset: 23", "---", ""].join("\n"),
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
              file: "raw/books/b.pdf",
              shelf: "epp",
              pages: 282,
              sections: [{ id: "s1", level: 1, title: "第一节", from: 281, to: 282 }],
            },
          },
        ],
      },
      NOW,
    );
    const completeTeach = vi.fn().mockResolvedValue(fixedResponse());
    await runCanvasReview(
      request({ canvasId: f.canvasId, action: "fix" }),
      makeDeps(f, {
        completeTeach,
        completeReview: () => Promise.resolve('{"verdict":"ok","issues":[]}'),
        readSection: () => Promise.resolve("原文"),
      }),
    );
    const node = cardOf(f)!;
    expect(node.text).toContain("原书 pp.258–259");
    expect(node.text).not.toContain("281");
    expect((node.xuegen.card as Record<string, unknown>).pages).toEqual({ from: 281, to: 282 });
  });

  it("preserves covers and terms when the model omits them", async () => {
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: doubt } })] });
    const completeTeach = vi.fn().mockResolvedValue(
      JSON.stringify({
        card: { n: 1, total: 2, title: "定义卡", covers: [], paragraphs: ["改好。"], terms: [] },
        summary: "改好。",
      }),
    );
    await runCanvasReview(
      request({ canvasId: f.canvasId, action: "fix" }),
      makeDeps(f, {
        completeTeach,
        completeReview: () => Promise.resolve('{"verdict":"ok","issues":[]}'),
      }),
    );
    expect(cardOf(f)?.xuegen.card).toMatchObject({
      covers: ["定义"],
      terms: ["定义"],
    });
  });

  it("does not recheck again when the recheck returns doubt", async () => {
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: doubt } })] });
    const completeTeach = vi.fn().mockResolvedValue(fixedResponse());
    const completeReview = vi
      .fn()
      .mockResolvedValue('{"verdict":"doubt","issues":[{"claim":"甲","book":"乙","fix":"丙"}]}');
    await runCanvasReview(
      request({ canvasId: f.canvasId, action: "fix" }),
      makeDeps(f, { completeReview, completeTeach }),
    );
    expect(completeTeach).toHaveBeenCalledTimes(1);
    expect(completeReview).toHaveBeenCalledTimes(1);
    expect(cardOf(f)?.xuegen.review).toMatchObject({ verdict: "doubt" });
  });

  it("does not write when the card is deleted during the fix model call", async () => {
    const f = setup({ nodes: [materialNode(), cardNode({ xuegen: { review: doubt } })] });
    const completeTeach = vi.fn(async () => {
      patchCanvas(f.vault, f.canvasId, { removeNodes: ["c1"] }, NOW);
      return fixedResponse();
    });
    const completeReview = vi.fn();
    const reply = await runCanvasReview(
      request({ canvasId: f.canvasId, action: "fix" }),
      makeDeps(f, { completeReview, completeTeach }),
    );
    expect(reply.ok).toBe(true);
    expect(cardOf(f)).toBeUndefined();
    expect(completeReview).not.toHaveBeenCalled();
  });
});
