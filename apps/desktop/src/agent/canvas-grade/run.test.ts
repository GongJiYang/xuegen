// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasGradeRequest } from "../../shared/canvas-ask.js";
import { LESSON_TARGET } from "../../shared/canvas-teach.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { readSectionText } from "../canvas/read-section.js";
import { runCanvasGrade } from "./run.js";
import type { CanvasGradeDeps } from "./deps.js";

const NOW = "2026-12-22T10:00:00.000Z";
let base: string | null = null;

afterEach(() => {
  if (base !== null) rmSync(base, { recursive: true, force: true });
  base = null;
});

function setup(options: { check?: string | null; tries?: unknown[] } = {}) {
  base = mkdtempSync(join(tmpdir(), "xuegen-grade-run-"));
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  writeFileSync(join(vault, "raw", "articles", "a.md"), ["L0", "L1", "L2", "L3", "L4", "L5"].join("\n"), "utf8");
  const canvas = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: NOW }, join(base, "home"));
  const card: Record<string, unknown> = {
    n: 1,
    total: 1,
    title: "定义卡",
    covers: ["定义"],
    paragraphs: ["这张卡正文 CARD_FULL"],
    terms: ["定义"],
    pages: { from: 2, to: 3 },
  };
  if (options.check !== null) card.check = options.check ?? "为什么成立？";
  patchCanvas(
    vault,
    canvas.id,
    {
      addNodes: [
        {
          id: "m1",
          type: "text",
          x: 100,
          y: 50,
          width: 320,
          height: 200,
          text: "# Book",
          xuegen: {
            kind: "material",
            format: "md",
            title: "Book",
            file: "raw/articles/a.md",
            status: "ready",
            sections: [{ id: "s1", level: 1, title: "第一节", from: 1, to: 6 }],
          },
        },
        {
          id: "c1",
          type: "text",
          x: 516,
          y: 50,
          width: 480,
          height: 200,
          text: "## 第 1 张 · 定义卡\n\n这张卡正文 CARD_FULL\n\n想一想：为什么成立？",
          xuegen: {
            kind: "card",
            card,
            summary: "讲清定义。",
            source: { material: "m1", section: "s1", title: "第一节" },
            ...(options.tries === undefined ? {} : { tries: options.tries }),
            at: NOW,
          },
        },
      ],
    },
    NOW,
  );
  return { vault, canvasId: canvas.id };
}

function deps(
  f: { vault: string; canvasId: string },
  complete: (systemPrompt: string, user: string) => Promise<string>,
): CanvasGradeDeps {
  return {
    readDoc: (canvasId) => readCanvas(f.vault, canvasId),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(f.vault, canvasId, patch, now);
    },
    readSection: (material, section, range) => readSectionText(f.vault, material, section, range),
    complete,
    now: () => NOW,
  };
}

function request(f: { canvasId: string }, overrides: Partial<CanvasGradeRequest> = {}): CanvasGradeRequest {
  return {
    type: "canvas-grade",
    requestId: "r1",
    canvasId: f.canvasId,
    nodeId: "c1",
    answer: "我的答案",
    ...overrides,
  };
}

describe("runCanvasGrade", () => {
  it("sends card, pages ±1, question, prior tries and this answer", async () => {
    const tries = [0, 1, 2, 3].map((index) => ({
      answer: `旧答${index}`,
      verdict: "wrong",
      text: `旧结果${index}`,
      at: `2026-12-2${index}T10:00:00.000Z`,
    }));
    const f = setup({ tries });
    const complete = vi.fn().mockResolvedValue(JSON.stringify({ verdict: "right", text: "抓住了关键。" }));
    const reply = await runCanvasGrade(request(f), deps(f, complete));
    expect(reply).toEqual({ type: "canvas-grade-reply", requestId: "r1", ok: true, verdict: "right", text: "抓住了关键。" });
    const [systemPrompt, user] = complete.mock.calls[0] as [string, string];
    expect(systemPrompt).toContain("读者在一张讲书卡片的末尾答了一道小题");
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("为什么成立？");
    expect(user).toContain("旧答3");
    expect(user).toContain("旧结果3");
    expect(user).not.toContain("旧答0");
    expect(user).toContain("我的答案");
    expect(user).toContain("【第 1 行】");
    expect(user).not.toContain("L5");
  });

  it("appends a try and keeps only the latest five, changing only tries", async () => {
    const tries = [0, 1, 2, 3, 4].map((index) => ({
      answer: `旧答${index}`,
      verdict: "wrong",
      text: `旧结果${index}`,
      at: `2026-12-2${index}T10:00:00.000Z`,
    }));
    const f = setup({ tries });
    const complete = vi.fn().mockResolvedValue(JSON.stringify({ verdict: "partial", text: "对了一半。" }));
    const reply = await runCanvasGrade(request(f), deps(f, complete));
    expect(reply).toMatchObject({ ok: true, verdict: "partial", text: "对了一半。" });
    const doc = readCanvas(f.vault, f.canvasId);
    const node = doc.nodes.find((item) => item.id === "c1");
    expect(node?.xuegen.kind).toBe("card");
    expect(node?.xuegen.summary).toBe("讲清定义。");
    expect(node?.text).toContain("CARD_FULL");
    const saved = node?.xuegen.tries as Array<Record<string, unknown>>;
    expect(saved).toHaveLength(5);
    expect(saved[0]?.answer).toBe("旧答1");
    expect(saved[4]).toEqual({ answer: "我的答案", verdict: "partial", text: "对了一半。", at: NOW });
  });

  it("retries once on invalid output and fails without writing", async () => {
    const f = setup();
    const before = JSON.stringify(readCanvas(f.vault, f.canvasId));
    const complete = vi.fn().mockResolvedValue("bad");
    const reply = await runCanvasGrade(request(f), deps(f, complete));
    expect(reply).toEqual({
      type: "canvas-grade-reply",
      requestId: "r1",
      ok: false,
      error: expect.stringContaining("没批出来："),
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(readCanvas(f.vault, f.canvasId))).toBe(before);
  });

  it("grades a lesson-topic card with no material node and says there is no original text", async () => {
    const f = setup();
    patchCanvas(
      f.vault,
      f.canvasId,
      {
        removeNodes: ["m1"],
        setNodes: [
          {
            id: "c1",
            xuegen: {
              source: { material: LESSON_TARGET, section: "ds/D2", title: "环形队列" },
              lesson: "ds/D2",
            },
          },
        ],
      },
      NOW,
    );
    const complete = vi.fn().mockResolvedValue(JSON.stringify({ verdict: "right", text: "抓住了关键。" }));
    const reply = await runCanvasGrade(request(f), deps(f, complete));
    expect(reply).toMatchObject({ ok: true, verdict: "right" });
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).toContain("CARD_FULL");
    expect(user).toContain("这次没有原文");
    const card = readCanvas(f.vault, f.canvasId).nodes.find((item) => item.id === "c1");
    const tries = card?.xuegen.tries as Array<Record<string, unknown>>;
    expect(tries?.at(-1)).toMatchObject({ answer: "我的答案", verdict: "right" });
  });

  it("rejects cards without a check or missing node without calling the model", async () => {
    const noCheck = setup({ check: null });
    const complete = vi.fn();
    expect((await runCanvasGrade(request(noCheck), deps(noCheck, complete))).ok).toBe(false);
    expect(complete).not.toHaveBeenCalled();
    const missing = await runCanvasGrade(request(noCheck, { nodeId: "nope" }), deps(noCheck, complete));
    expect(missing.ok).toBe(false);
    expect(complete).not.toHaveBeenCalled();
  });
});
