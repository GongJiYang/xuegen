import type { CanvasDoc, CanvasFreeSection } from "@shared/canvas-doc.js";
import type { CanvasSectionLessonsResult } from "@shared/canvas-course.js";
import { extractSectionNumber } from "@shared/section-number.js";
import * as client from "../../core/client.js";
import { materialOf } from "../../core/canvas/material-view.js";
import { realNowIso, todayKey } from "../../core/today.js";
import { materialNodeById } from "./canvas-page-teach-helpers.js";
import { waitForCanvasWrites } from "../../core/canvas/write-gate.js";

export const SECTION_LESSONS_TIMEOUT_MS = 3000;

export function sectionLabelOf(title: string): string {
  const trimmed = title.trim();
  if (trimmed === "") return trimmed;
  if (extractSectionNumber(trimmed) !== null && !trimmed.startsWith("§")) return `§${trimmed}`;
  return trimmed;
}

export function freeSectionOf(
  doc: CanvasDoc,
  materialId: string,
  sectionId: string,
): CanvasFreeSection | null {
  const node = materialNodeById(doc, materialId);
  if (node === undefined) return null;
  const material = materialOf(node);
  const section = material?.sections.find((item) => item.id === sectionId);
  if (section === undefined) return null;
  return {
    material: materialId,
    section: sectionId,
    label: sectionLabelOf(section.title),
    at: realNowIso(),
  };
}

export async function choiceForSection(
  canvasId: string,
  materialId: string,
  sectionId: string,
): Promise<CanvasSectionLessonsResult | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SECTION_LESSONS_TIMEOUT_MS);
  });
  try {
    await waitForCanvasWrites(canvasId);
    const reply = await Promise.race([
      client.data({
        kind: "canvas.sectionLessons",
        id: canvasId,
        material: materialId,
        section: sectionId,
        today: todayKey(),
      }),
      timeout,
    ]);
    if (reply === null || !reply.ok) return null;
    return reply.data;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}
