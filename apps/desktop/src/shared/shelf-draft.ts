/**
 * 书房排书（设计稿 shelf-pacing-1130）：`bookshelf.mjs week` 与 `draft list|accept|drop` 的输出，
 * 以及对应的桌面数据请求。data-protocol.ts 已到行数上限，所以单放。
 */

/** One book's pages on one day (`week`). */
export interface ShelfWeekBook { slug: string; short: string; slot: "planned" | "free" | "guided"; pages: number }
export interface ShelfWeekDay {
  date: string;          // YYYY-MM-DD
  weekday: string;       // 一 … 日
  total: number;         // pages that day, 自读 + 导读 (课后读 not counted)
  over: boolean;         // total > cap
  books: ShelfWeekBook[];
}
/** `bookshelf.mjs week --json`: Monday to Sunday. */
export interface ShelfWeek { from: string; to: string; cap: number; days: ShelfWeekDay[] }

export type ShelfDraftOptionKind = "as-is" | "light-days" | "queue" | "ignore-cap";
export interface ShelfDraftOption {
  kind: ShelfDraftOptionKind;
  days: string | null;   // "mon,tue,thu" or null (every day)
  start: string;
  end: string;
  maxDaily: number;
  overDays: string[];
  shifted: { slug: string; short: string; from: string; to: string }[];
  /** Every segment's day under this option, in order. */
  rows: { index: number; title: string; from: number; to: number; date: string }[];
}
export interface ShelfDraftProblem { slug: string; index: number; title: string; pages: number }
/** One draft of `bookshelf.mjs draft list --json`. */
export interface ShelfDraft {
  slug: string;
  title: string;
  short: string;
  slot: "planned" | "free" | "guided";
  reason: string | null;
  pages: number;
  segments: number;
  segmentPages: { min: number; max: number };
  problems: ShelfDraftProblem[];
  fits: boolean;
  recommended: ShelfDraftOptionKind;
  options: ShelfDraftOption[];
}

export type ShelfPacingRequest =
  | { kind: "shelf.week"; today: string; from?: string }
  | { kind: "shelf.drafts"; today: string }
  | { kind: "shelf.draftAccept"; slug: string; option: ShelfDraftOptionKind; today: string }
  | { kind: "shelf.draftDrop"; slug: string; today: string };

export interface ShelfPacingResponseMap {
  "shelf.week": ShelfWeek;
  "shelf.drafts": ShelfDraft[];
  "shelf.draftAccept": { slug: string; option: ShelfDraftOptionKind; status: "reading" | "queued"; start: string; end: string };
  "shelf.draftDrop": { slug: string; dropped: boolean };
}

export const SHELF_DRAFT_OPTIONS: readonly ShelfDraftOptionKind[] = ["as-is", "light-days", "queue", "ignore-cap"];
