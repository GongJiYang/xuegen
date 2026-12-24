import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";
import { normalizeLearning } from "../../shared/learning-flow/settings.js";
import type { MaterialSection } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import { createCanvas, patchCanvas, readCanvas } from "../canvas-store.js";
import { readSectionText } from "../canvas/read-section.js";
import type { CanvasTeachDeps } from "./run.js";

export const NOW = "2026-12-22T10:00:00.000Z";

export interface Fixture {
  base: string;
  vault: string;
  canvasId: string;
  file: string;
  materialId: string;
}

export function setupFixture(options: {
  lines?: string[];
  section?: MaterialSection;
  x?: number;
  y?: number;
  materialId?: string;
} = {}): Fixture {
  const base = mkdtempSync(join(tmpdir(), "xuegen-teach-run-"));
  const vault = join(base, "vault");
  mkdirSync(join(vault, "wiki"), { recursive: true });
  mkdirSync(join(vault, "raw", "articles"), { recursive: true });
  const lines = options.lines ?? ["line1", "line2", "line3", "line4"];
  writeFileSync(join(vault, "raw", "articles", "a.md"), lines.join("\n"), "utf8");
  const materialId = options.materialId ?? "m1";
  const canvas = createCanvas(vault, { title: "C", subject: null, today: "2026-12-22", now: NOW }, join(base, "home"));
  const section = options.section ?? { id: "s1", level: 1 as const, title: "第一节", from: 1, to: lines.length };
  patchCanvas(
    vault,
    canvas.id,
    {
      addNodes: [
        {
          id: materialId,
          type: "text",
          x: options.x ?? 100,
          y: options.y ?? 50,
          width: 320,
          height: 200,
          text: "# Book",
          xuegen: {
            kind: "material",
            format: "md",
            title: "Book",
            file: "raw/articles/a.md",
            status: "ready",
            sections: [section],
          },
        },
      ],
    },
    NOW,
  );
  return { base, vault, canvasId: canvas.id, file: join(vault, "raw", "articles", "a.md"), materialId };
}

export function makeDeps(
  fixture: Fixture,
  options: {
    complete: (systemPrompt: string, user: string) => Promise<string>;
    exec?: RunExecFile;
    settings?: LearningSettings;
    now?: () => string;
  },
): CanvasTeachDeps {
  let nextId = 1;
  return {
    readDoc: (canvasId) => readCanvas(fixture.vault, canvasId),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(fixture.vault, canvasId, patch, now);
    },
    readSection: (material, section, range) =>
      readSectionText(fixture.vault, material, section, range, options.exec),
    complete: options.complete,
    settings: () => options.settings ?? normalizeLearning({}),
    now: options.now ?? (() => NOW),
    newId: (prefix) => `${prefix}${nextId++}`,
  };
}

export function firstResponse(overrides: { plan?: unknown[]; card?: Record<string, unknown>; summary?: string } = {}): string {
  return JSON.stringify({
    plan: overrides.plan ?? [
      { title: "定义", from: 1, to: 2 },
      { title: "例子", from: 3, to: 4 },
    ],
    card: {
      n: 1,
      total: 2,
      title: "定义卡",
      covers: ["定义"],
      paragraphs: ["这是定义。"],
      check: "想一想？",
      terms: ["定义"],
      pages: { from: 1, to: 2 },
      ...overrides.card,
    },
    summary: overrides.summary ?? "讲清定义。",
  });
}

export function nextResponse(overrides: { n?: number; total?: number; card?: Record<string, unknown>; summary?: string } = {}): string {
  return JSON.stringify({
    card: {
      n: overrides.n ?? 2,
      total: overrides.total ?? 2,
      title: "例子卡",
      paragraphs: ["这是例子。"],
      check: "再想一想？",
      terms: ["例子"],
      pages: { from: 3, to: 4 },
      ...overrides.card,
    },
    summary: overrides.summary ?? "讲清例子。",
  });
}
