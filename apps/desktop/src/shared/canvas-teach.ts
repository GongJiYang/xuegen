import { isCanvasId } from "./canvas-doc.js";
import { isLessonKey } from "./canvas-doc-types.js";
import type { CanvasDocNode } from "./canvas-doc-types.js";
import { cardFromArgs } from "./lesson-card.js";
import type { SectionTone } from "./canvas-tone.js";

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

export const TEACH_PLAN_MAX = 20;

export interface TeachPlanItem {
  title: string;
  from?: number;
  to?: number;
}

export interface TeachCard {
  n: number;
  total?: number;
  title: string;
  covers: string[];
  paragraphs: string[];
  check?: string;
  terms: string[];
  pages?: { from: number; to: number };
}

export interface TeachReadyCard {
  card: TeachCard;
  summary: string;
}

export interface TeachSectionState {
  status: "teaching" | "done";
  plan: TeachPlanItem[];
  cards: string[];
  tone?: SectionTone;
  ready?: TeachReadyCard;
}

export type TeachState = Record<string, TeachSectionState>;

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
  if (value.lesson !== undefined && !isLessonKey(value.lesson)) return false;
  return value.action === "next" || value.action === "prepare" || value.action === "stop";
}

export function isCanvasTeachRequestRecord(value: unknown): value is CanvasTeachRequest {
  return isRecord(value) && isCanvasTeachRequest(value);
}

function planItemFrom(value: unknown): TeachPlanItem | null {
  if (!isRecord(value) || typeof value.title !== "string" || value.title.trim() === "") return null;
  const item: TeachPlanItem = { title: value.title.trim() };
  if (value.from !== undefined) {
    if (typeof value.from !== "number" || !Number.isInteger(value.from)) return null;
    item.from = value.from;
  }
  if (value.to !== undefined) {
    if (typeof value.to !== "number" || !Number.isInteger(value.to)) return null;
    item.to = value.to;
  }
  return item;
}

function teachCardFrom(value: unknown): TeachCard | null {
  if (!isRecord(value)) return null;
  const view = cardFromArgs(value);
  if (view === null) return null;
  const card: TeachCard = {
    n: view.n,
    ...(view.total !== undefined ? { total: view.total } : {}),
    title: view.title,
    covers: view.covers,
    paragraphs: view.paragraphs,
    ...(view.check !== undefined ? { check: view.check } : {}),
    terms: view.terms,
    ...(view.pages !== undefined ? { pages: view.pages } : {}),
  };
  return card;
}

function readyFrom(value: unknown): TeachReadyCard | null {
  if (!isRecord(value) || typeof value.summary !== "string") return null;
  const card = teachCardFrom(value.card);
  if (card === null) return null;
  return { card, summary: value.summary };
}

function sectionStateFrom(value: unknown): TeachSectionState | null {
  if (!isRecord(value)) return null;
  if (value.status !== "teaching" && value.status !== "done") return null;
  if (!Array.isArray(value.plan) || !Array.isArray(value.cards)) return null;
  const plan: TeachPlanItem[] = [];
  for (const raw of value.plan) {
    const item = planItemFrom(raw);
    if (item === null) return null;
    plan.push(item);
  }
  const cards = value.cards.filter((id): id is string => typeof id === "string" && id !== "");
  const state: TeachSectionState = { status: value.status, plan, cards };
  if (value.tone === 1 || value.tone === 2 || value.tone === 3 || value.tone === 4) state.tone = value.tone;
  const ready = readyFrom(value.ready);
  if (ready !== null) state.ready = ready;
  return state;
}

export function teachStateFrom(value: unknown): TeachState {
  if (!isRecord(value)) return {};
  const state: TeachState = {};
  for (const [sectionId, raw] of Object.entries(value)) {
    const parsed = sectionStateFrom(raw);
    if (parsed !== null) state[sectionId] = parsed;
  }
  return state;
}

export function teachCardMarkdown(card: TeachCard): string {
  const lines = [`## 第 ${card.n} 张 · ${card.title}`];
  if (card.pages !== undefined) lines.push("", `原书 pp.${card.pages.from}–${card.pages.to}`);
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
}): CanvasDocNode {
  return {
    id: input.id,
    type: "text",
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: TEACH_CARD_WIDTH,
    height: Math.round(input.height),
    text: teachCardMarkdown(input.card),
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
