import type { CourseCompactResult } from "@shared/course-compact.js";
import { compactStrings } from "./strings.js";

export interface CompactRowView {
  id: string;
  content: string;
  /** 「12-14 周一」 */
  before: string;
  after: string;
}

/** 弹框里一门课的一段。 */
export interface CompactSectionView {
  slug: string;
  title: string;
  /** 前面的行；超过 4 行时只放前 2 行。 */
  rows: CompactRowView[];
  /** 超过 4 行时中间折成一行「… D9–D14 同样往前挪」，否则 null。 */
  folded: string | null;
  /** 超过 4 行时的最后 1 行，否则 []。 */
  tail: CompactRowView[];
  /** 「结课 01-11 → 01-06；周期不动。」；日期不动或没有要挪的为 null。 */
  end: string | null;
  keepDates: boolean;
  /** 第二个单选的文字：keepDates 且有空出日时带日期。 */
  keepLabel: string;
  /** 这门课有没有要挪的课（keepDates 时看往前排会不会挪，见 hook）。 */
  changed: boolean;
}

/** `YYYY-MM-DD` → 「12-14 周一」。 */
export function dayLabel(iso: string): string {
  const weekdays = "日一二三四五六";
  return `${iso.slice(5)} 周${weekdays[new Date(`${iso}T00:00:00`).getDay()]}`;
}

function rowView(result: CourseCompactResult, move: CourseCompactResult["moves"][number]): CompactRowView {
  const row = result.rows.find((candidate) => candidate.id === move.id);
  return {
    id: move.id,
    content: row?.content ?? "",
    before: dayLabel(move.from),
    after: dayLabel(move.to),
  };
}

function foldedLabel(result: CourseCompactResult): string | null {
  const moves = result.moves;
  if (!folds(result)) return null;
  const first = moves[2]?.id ?? "";
  const last = moves[moves.length - 2]?.id ?? "";
  return compactStrings.folded(first, last);
}

function endLabel(result: CourseCompactResult): string | null {
  if (result.keepDates || result.moves.length === 0) return null;
  return compactStrings.end(result.endBefore.slice(5), result.endAfter.slice(5));
}

function keepLabel(result: CourseCompactResult): string {
  if (result.keepDates && result.freed.length > 0) {
    return compactStrings.keepFreed(result.freed.map((day) => day.slice(5)).join("、"));
  }
  return compactStrings.keep;
}

export function compactSection(
  slug: string,
  title: string,
  result: CourseCompactResult,
  changed: boolean,
): CompactSectionView {
  const moves = result.moves;
  const folded = folds(result);
  return {
    slug,
    title,
    rows: moves.slice(0, folded ? 2 : moves.length).map((move) => rowView(result, move)),
    folded: foldedLabel(result),
    tail: folded ? moves.slice(-1).map((move) => rowView(result, move)) : [],
    end: endLabel(result),
    keepDates: result.keepDates,
    keepLabel: keepLabel(result),
    changed,
  };
}

function folds(result: CourseCompactResult): boolean {
  return result.moves.length > 4;
}
