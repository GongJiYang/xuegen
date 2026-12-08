/**
 * 学习地图「路线」页签的视图模型（纯函数）。
 *
 * 把 `map.route` 的报告拼成页面要的摘要与周期行：主项 / 辅助、按资料估出的
 * 课次条与说明、右边状态。顺序照报告的 `rows` 原样，不在这里排序，也不写死
 * 日期。不碰 React、client 或时间。
 */

import type { MapRoute, MapRouteRow, MapRouteSubject } from "@shared/learning-map.js";
import { mapStrings } from "./strings.js";

export interface RouteRowView {
  /** id + start。 */
  key: string;
  recovery: boolean;
  /** 「C2」；恢复周行用 routeRecovery(MM-DD, MM-DD) 作为整行文字。 */
  label: string;
  /** 「01-13 – 03-02」（MM-DD）。 */
  dates: string;
  when: "past" | "now" | "next" | "later";
  /** 主项名用「 · 」连。 */
  mains: string;
  /** routeAux("…")；没有辅助为 ""。 */
  aux: string;
  /** 每门主项一段 routeEst，用「；」连。 */
  est: string;
  /** 主项 lessons 之和 / 最大行之和；本行主项 lessons 全为 null 时为 null。 */
  bar: number | null;
  status: string;
  tone: "now" | "warn" | "soft";
}

export interface RouteView {
  summary: string;
  rows: RouteRowView[];
  empty: boolean;
}

/** 日期字符串的后 5 位（MM-DD）。 */
function short(date: string): string {
  return date.slice(-5);
}

/** 本行主项有资料的课次之和；全是 null 时为 null。 */
function lessonsOf(row: MapRouteRow): number | null {
  const counts = row.main.map((item) => item.lessons).filter((n): n is number => n !== null);
  if (counts.length === 0) return null;
  return counts.reduce((sum, n) => sum + n, 0);
}

function estOf(item: MapRouteSubject, when: MapRouteRow["when"]): string {
  if (when === "now" && item.done !== null && item.lessons !== null) {
    return mapStrings.routeEstDone(item.done, item.lessons);
  }
  return mapStrings.routeEst(item.title, item.lessons);
}

function estList(row: MapRouteRow): string {
  const allMissing =
    row.main.length > 0 &&
    row.main.every((item) => item.title === null && item.lessons === null);
  if (allMissing) return mapStrings.routeEstNone;
  return row.main.map((item) => estOf(item, row.when)).join("；");
}

function statusOf(row: MapRouteRow): string {
  if (row.when === "past") return mapStrings.routePast;
  if (row.when === "now") return mapStrings.routeNow(short(row.end));
  if (row.missing > 0) return mapStrings.routeMissing(row.missing);
  return mapStrings.routeStart(short(row.start));
}

function toneOf(row: MapRouteRow): RouteRowView["tone"] {
  if (row.when === "now") return "now";
  if (row.missing > 0 && row.when !== "past") return "warn";
  return "soft";
}

function rowView(row: MapRouteRow, max: number): RouteRowView {
  const total = lessonsOf(row);
  const bar = total === null || max <= 0 ? null : total / max;
  const label = row.recovery
    ? mapStrings.routeRecovery(short(row.start), short(row.end))
    : row.id;
  return {
    key: `${row.id}-${row.start}`,
    recovery: row.recovery,
    label,
    dates: `${short(row.start)} – ${short(row.end)}`,
    when: row.when,
    mains: row.main.map((item) => item.name).join(" · "),
    aux: row.aux.length > 0 ? mapStrings.routeAux(row.aux.join(" · ")) : "",
    est: estList(row),
    bar,
    status: statusOf(row),
    tone: toneOf(row),
  };
}

/** 拼出「路线」页签的摘要与周期行。 */
export function routeView(data: MapRoute): RouteView {
  const max = data.rows.reduce((top, row) => Math.max(top, lessonsOf(row) ?? 0), 0);
  return {
    summary: mapStrings.routeSummary(
      data.route,
      data.counts.cycles,
      data.counts.filled,
      data.counts.missing,
    ),
    rows: data.rows.map((row) => rowView(row, max)),
    empty: data.rows.length === 0,
  };
}
