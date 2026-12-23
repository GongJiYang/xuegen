import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CanvasDoc, CanvasDocNode, CanvasPatch } from "../../shared/canvas-doc.js";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { readSectionText } from "../canvas/read-section.js";
import type { CanvasAskDeps } from "./deps.js";

export const NOW = "2026-12-22T10:00:00.000Z";

export interface AskFixture {
  base: string;
  vault: string;
  canvasId: string;
  file: string;
  materialId: string;
  cardId: string;
}

export function setupAskFixture(options: { lines?: string[]; extraNodes?: CanvasDocNode[]; edges?: CanvasDoc["edges"] } = {}): AskFixture {
  const base = mkdtempSync(join(tmpdir(), "xuegen-ask-run-"));
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  const lines = options.lines ?? ["L0", "L1", "L2", "L3", "L4", "L5"];
  writeFileSync(join(vault, "raw", "articles", "a.md"), lines.join("\n"), "utf8");
  const canvas = createCanvas(vault, { title: "画布题", subject: null, today: "2026-12-22", now: NOW }, join(base, "home"));
  const materialId = "m1";
  const cardId = "c1";
  const nodes: CanvasDocNode[] = [
    {
      id: materialId,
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
        teach: { s1: { status: "teaching", plan: [{ title: "定义" }], cards: [cardId], tone: 3 } },
      },
    },
    {
      id: cardId,
      type: "text",
      x: 516,
      y: 50,
      width: 480,
      height: 200,
      text: "## 第 1 张 · 定义卡\n\n这张卡正文 CARD_FULL",
      xuegen: {
        kind: "card",
        card: {
          n: 1,
          total: 2,
          title: "定义卡",
          covers: ["定义"],
          paragraphs: ["这张卡正文 CARD_FULL"],
          check: "想一想？",
          terms: ["定义"],
          pages: { from: 2, to: 3 },
        },
        summary: "讲清定义。",
        source: { material: materialId, section: "s1", title: "第一节" },
        at: NOW,
      },
    },
    ...(options.extraNodes ?? []),
  ];
  patchCanvas(
    vault,
    canvas.id,
    { addNodes: nodes, ...(options.edges === undefined ? {} : { addEdges: options.edges }) },
    NOW,
  );
  return { base, vault, canvasId: canvas.id, file: join(vault, "raw", "articles", "a.md"), materialId, cardId };
}

export function makeAskDeps(
  fixture: AskFixture,
  options: {
    complete: (systemPrompt: string, user: string) => Promise<string>;
    settings?: LearningSettings;
    now?: () => string;
    readSection?: CanvasAskDeps["readSection"];
    patchDoc?: (canvasId: string, patch: CanvasPatch, now: string) => void;
  },
): CanvasAskDeps {
  let nextId = 1;
  return {
    readDoc: (canvasId) => readCanvas(fixture.vault, canvasId),
    patchDoc:
      options.patchDoc ??
      ((canvasId, patch, now) => {
        patchCanvas(fixture.vault, canvasId, patch, now);
      }),
    readSection:
      options.readSection ??
      ((material, section, range) => readSectionText(fixture.vault, material, section, range)),
    complete: options.complete,
    settings: () => options.settings ?? normalizeLearning({}),
    now: options.now ?? (() => NOW),
    newId: (prefix) => `${prefix}${nextId++}`,
  };
}

export function answerResponse(overrides: { title?: string; paragraphs?: string[]; summary?: string } = {}): string {
  return JSON.stringify({
    title: overrides.title ?? "因为定义",
    paragraphs: overrides.paragraphs ?? ["第一段回答。", "第二段回答。"],
    summary: overrides.summary ?? "回答小结。",
  });
}
