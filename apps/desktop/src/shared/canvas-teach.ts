import { isCanvasId } from "./canvas-doc.js";
import { isLessonKey } from "./canvas-doc-types.js";
import type { CanvasDocNode } from "./canvas-doc-types.js";
import type { TeachCard } from "./canvas-teach-state.js";

export { teachStateFrom, isTeachSectionState, LESSON_TEACH_PLAN_MAX, TEACH_PLAN_MAX } from "./canvas-teach-state.js";
export type {
  TeachCard,
  TeachPlanItem,
  TeachReadyCard,
  TeachSectionState,
  TeachState,
} from "./canvas-teach-state.js";

export const LESSON_TARGET = "@lesson";

export function isLessonTarget(materialId: string, sectionId: string, lesson?: string): boolean {
  return materialId === LESSON_TARGET && isLessonKey(sectionId) && sectionId === lesson;
}

export type CanvasTeachAction = "next" | "prepare" | "stop";

export interface CanvasTeachRequest {
  type: "canvas-teach";
  requestId: string;
  canvasId: string;
  materialId: string;
  sectionId: string;
  action: CanvasTeachAction;
  lesson?: string;
}

export type CanvasTeachReply =
  | { type: "canvas-teach-reply"; requestId: string; ok: true; nodeId?: string; done: boolean }
  | { type: "canvas-teach-reply"; requestId: string; ok: false; error: string };

export interface TeachCardSource {
  material: string;
  section: string;
  title: string;
}

export const TEACH_CARD_WIDTH = 480;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && !/[\r\n\0]/.test(value);
}

export function isCanvasTeachRequest(value: Record<string, unknown>): boolean {
  if (!isRecord(value) || value.type !== "canvas-teach") return false;
  const keys = ["type", "requestId", "canvasId", "materialId", "sectionId", "action", "lesson"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (!isShortId(value.materialId) || !isShortId(value.sectionId)) return false;
  if (value.materialId === LESSON_TARGET) {
    if (typeof value.lesson !== "string" || !isLessonTarget(value.materialId, value.sectionId, value.lesson)) {
      return false;
    }
  } else if (value.lesson !== undefined && !isLessonKey(value.lesson)) {
    return false;
  }
  return value.action === "next" || value.action === "prepare" || value.action === "stop";
}

export function isCanvasTeachRequestRecord(value: unknown): value is CanvasTeachRequest {
  return isRecord(value) && isCanvasTeachRequest(value);
}

export function teachCardMarkdown(card: TeachCard, pagesText?: string): string {
  const lines = [`## 第 ${card.n} 张 · ${card.title}`];
  if (card.pages !== undefined) lines.push("", pagesText ?? `原书 pp.${card.pages.from}–${card.pages.to}`);
  lines.push("", card.paragraphs.join("\n\n"));
  if (card.check !== undefined) lines.push("", `想一想：${card.check}`);
  return lines.join("\n");
}

export function buildTeachCardNode(input: {
  id: string;
  x: number;
  y: number;
  height: number;
  card: TeachCard;
  summary: string;
  source: TeachCardSource;
  at: string;
  lesson?: string | undefined;
  pagesLabel?: string | undefined;
}): CanvasDocNode {
  return {
    id: input.id,
    type: "text",
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: TEACH_CARD_WIDTH,
    height: Math.round(input.height),
    text: teachCardMarkdown(input.card, input.pagesLabel),
    xuegen: {
      kind: "card",
      card: input.card,
      summary: input.summary,
      source: input.source,
      at: input.at,
      ...(input.lesson !== undefined ? { lesson: input.lesson } : {}),
    },
  };
}
