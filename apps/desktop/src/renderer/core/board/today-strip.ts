import type { ControlCardGroup, ControlCardView } from "./control-card.js";

/** 今日条的文案（plan-map-1208 ①）。 */
export const todayStripStrings = {
  today: "今天",
  lesson: (text: string) => `上课 ${text}`,
  read: (done: number, total: number) => `阅读 ${done} / ${total}`,
  routine: (done: number, total: number) => `每日必做 ${done} / ${total}`,
  open: "展开 ▾",
  close: "收起 ▴",
} as const;

export interface TodayStripView {
  headline: string;
  /** 第一条没上的课（不含「原排 …」补课行），都上完或没有课为 null。 */
  lesson: string | null;
  read: { done: number; total: number } | null;
  routine: { done: number; total: number } | null;
}

function counts(view: ControlCardView, group: ControlCardGroup): { done: number; total: number } | null {
  const rows = view.rows.filter((row) => row.group === group);
  if (rows.length === 0) return null;
  return { done: rows.filter((row) => row.mark === "done").length, total: rows.length };
}

export function todayStrip(view: ControlCardView | null): TodayStripView | null {
  if (view === null) return null;
  const lesson =
    view.rows.find((row) => row.group === "lesson" && row.mark !== "done" && row.missed !== true)?.text ?? null;
  return {
    headline: view.headline,
    lesson,
    read: counts(view, "read"),
    routine: counts(view, "review"),
  };
}
