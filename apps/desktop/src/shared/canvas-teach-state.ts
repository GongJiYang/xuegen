import { cardFromArgs } from "./lesson-card.js";
import type { SectionTone } from "./canvas-tone.js";

export const TEACH_PLAN_MAX = 20;
export const LESSON_TEACH_PLAN_MAX = 12;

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

const PLAN_ITEM_KEYS = ["title", "from", "to"];
const CARD_KEYS = ["n", "total", "title", "covers", "paragraphs", "check", "terms", "pages"];
const READY_KEYS = ["card", "summary"];
const SECTION_STATE_KEYS = ["status", "plan", "cards", "tone", "ready"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isTone(value: unknown): value is SectionTone {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isPlanItem(value: unknown): value is TeachPlanItem {
  if (!isRecord(value) || !hasOnlyKeys(value, PLAN_ITEM_KEYS)) return false;
  if (typeof value.title !== "string" || value.title.trim() === "") return false;
  for (const key of ["from", "to"] as const) {
    const number = value[key];
    if (number !== undefined && (typeof number !== "number" || !Number.isInteger(number) || number < 1)) {
      return false;
    }
  }
  if (typeof value.from === "number" && typeof value.to === "number" && value.from > value.to) return false;
  return true;
}

function isTeachCardValue(value: unknown): value is TeachCard {
  if (!isRecord(value) || !hasOnlyKeys(value, CARD_KEYS)) return false;
  return cardFromArgs(value) !== null;
}

function isReadyCard(value: unknown): value is TeachReadyCard {
  if (!isRecord(value) || !hasOnlyKeys(value, READY_KEYS)) return false;
  return typeof value.summary === "string" && isTeachCardValue(value.card);
}

export function isTeachSectionState(value: unknown): value is TeachSectionState {
  if (!isRecord(value) || !hasOnlyKeys(value, SECTION_STATE_KEYS)) return false;
  if (value.status !== "teaching" && value.status !== "done") return false;
  if (!Array.isArray(value.plan) || value.plan.length > TEACH_PLAN_MAX) return false;
  if (!value.plan.every(isPlanItem)) return false;
  if (!Array.isArray(value.cards) || !value.cards.every((item) => typeof item === "string" && item !== "")) {
    return false;
  }
  if (value.tone !== undefined && !isTone(value.tone)) return false;
  if (value.ready !== undefined && !isReadyCard(value.ready)) return false;
  return true;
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
  return {
    n: view.n,
    ...(view.total !== undefined ? { total: view.total } : {}),
    title: view.title,
    covers: view.covers,
    paragraphs: view.paragraphs,
    ...(view.check !== undefined ? { check: view.check } : {}),
    terms: view.terms,
    ...(view.pages !== undefined ? { pages: view.pages } : {}),
  };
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
  if (isTone(value.tone)) state.tone = value.tone;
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
