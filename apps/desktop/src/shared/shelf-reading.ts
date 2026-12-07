/**
 * 读书重设计（12-03）：书的读法 / 做卡 / 代读要点，与论文。data-protocol.ts 已到行数上限，所以单放。
 */

import type { ShelfBook } from "./data-protocol.js";

export type ShelfMode = "self" | "proxy" | "course";
export type ShelfCards = "on" | "off";

/** `bookshelf.mjs outline`：书的会话左栏（分段 / 目录）与右栏（要点）要的数据。 */
export interface BookOutline {
  slug: string; title: string; short: string;
  mode: ShelfMode; cards: ShelfCards;
  unit: "段" | "节"; position: number; total: number; today: number | null;
  rows: { index: number; title: string; from: number; to: number; read: boolean; digest: boolean }[];
  toc: { label: string; title: string; from: number; to: number; sections: { label: string; title: string; from: number; to: number }[] }[];
  digests: { index: number; heading: string }[];
}

/** 书页的读法字段（`bookshelf.mjs list/today --json` 每本书都带）。 */
export interface ShelfReadingFields {
  mode: ShelfMode;
  cards: ShelfCards;
  /** 已写要点的段号（升序）。 */
  digests: number[];
}

/** `today --json` 里每本书另带：今天写的那段要点是否已看。 */
export interface ShelfTodayReadingFields extends ShelfReadingFields {
  digestSeenToday: boolean;
}

/** `today --json` 多带的 `self`：所有在读的非导读书（有 pace: segments 的书时脚本才给）。 */
export interface ShelfTodaySelf {
  self?: ShelfBook[];
}

export type PaperPriority = "high" | "medium" | "low";

/** One paper as `papers.mjs list/show --json` reports it (`paperItem`). */
export interface Paper {
  slug: string;
  title: string;
  authors: string;
  year: string;
  url: string;
  file: string;
  /** `pages:` 不是非负整数时脚本给 null。 */
  pages: number | null;
  priority: PaperPriority;
  cards: ShelfCards;
  /** 读完记的读法；还没读是空串。 */
  mode: "" | "proxy" | "self";
  added: string;
  read: string;
}

/** `papers.mjs list --json`：待读与读完两组（不读的不列）。 */
export interface PaperList {
  inbox: Paper[];
  done: Paper[];
}

export type ShelfReadingRequest =
  | { kind: "shelf.mode"; slug: string; mode: ShelfMode; today: string }
  | { kind: "shelf.cards"; slug: string; cards: ShelfCards }
  | { kind: "shelf.digestShow"; slug: string; index: number }
  | { kind: "shelf.digestSeen"; slug: string; index: number; today: string }
  | { kind: "shelf.outline"; slug: string; today: string }
  | { kind: "papers.list" }
  | { kind: "papers.priority"; slug: string; priority: PaperPriority }
  | { kind: "papers.cards"; slug: string; cards: ShelfCards }
  | { kind: "papers.drop"; slug: string }
  | { kind: "papers.show"; slug: string };

export interface ShelfReadingResponseMap {
  "shelf.mode": { slug: string; mode: ShelfMode };
  "shelf.cards": { slug: string; cards: ShelfCards };
  "shelf.digestShow": { slug: string; index: number; heading: string; text: string };
  "shelf.digestSeen": { slug: string; index: number; seen: true };
  "shelf.outline": BookOutline;
  "papers.list": PaperList;
  "papers.priority": { slug: string; priority: PaperPriority };
  "papers.cards": { slug: string; cards: ShelfCards };
  "papers.drop": { slug: string };
  "papers.show": Paper & { digest: string };
}

export const SHELF_READING_KINDS: readonly ShelfReadingRequest["kind"][] = [
  "shelf.mode",
  "shelf.cards",
  "shelf.digestShow",
  "shelf.digestSeen",
  "shelf.outline",
  "papers.list",
  "papers.priority",
  "papers.cards",
  "papers.drop",
  "papers.show",
];

const SHELF_MODES: readonly ShelfMode[] = ["self", "proxy", "course"];
const SHELF_CARDS_VALUES: readonly ShelfCards[] = ["on", "off"];
const PAPER_PRIORITIES: readonly PaperPriority[] = ["high", "medium", "low"];

/** Same non-empty slug rule as the other data guards (`/^[a-z0-9][a-z0-9-]*$/`). */
function isSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

/** Same `YYYY-MM-DD` rule as `data-guards.ts` (kept local: guards import this file). */
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

/** A digest `--index`: an integer ≥ 1. */
function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

/** 校验一个请求对象（data-guards 调）；slug 用现有 data-guards 里同样的非空字符串规则，index 是 ≥1 整数，today 是 YYYY-MM-DD。 */
export function isShelfReadingRequest(value: Record<string, unknown>): boolean {
  switch (value.kind) {
    case "shelf.mode":
      return (
        isSlug(value.slug) &&
        typeof value.mode === "string" &&
        (SHELF_MODES as readonly string[]).includes(value.mode) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "shelf.cards":
      return (
        isSlug(value.slug) &&
        typeof value.cards === "string" &&
        (SHELF_CARDS_VALUES as readonly string[]).includes(value.cards)
      );
    case "shelf.digestShow":
      return isSlug(value.slug) && isIndex(value.index);
    case "shelf.digestSeen":
      return (
        isSlug(value.slug) &&
        isIndex(value.index) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "shelf.outline":
      return isSlug(value.slug) && typeof value.today === "string" && isIsoDate(value.today);
    case "papers.list":
      return true;
    case "papers.priority":
      return (
        isSlug(value.slug) &&
        typeof value.priority === "string" &&
        (PAPER_PRIORITIES as readonly string[]).includes(value.priority)
      );
    case "papers.cards":
      return (
        isSlug(value.slug) &&
        typeof value.cards === "string" &&
        (SHELF_CARDS_VALUES as readonly string[]).includes(value.cards)
      );
    case "papers.drop":
    case "papers.show":
      return isSlug(value.slug);
    default:
      return false;
  }
}
