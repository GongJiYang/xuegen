/**
 * 每日必做（12-05）：条目、当天勾选与一周视图。data-protocol.ts 已到行数上限，所以单放。
 */

/** 一条必做：名字 + 星期（1 = 周一 … 7 = 周日）。 */
export interface RoutineItem {
  name: string;
  days: number[];
}

/** 某天的必做：该日应做与已做（都按条目顺序）。 */
export interface RoutineDay {
  date: string;
  due: string[];
  done: string[];
}

/** `routine.list` / `routine.edit` 的完整视图。 */
export interface RoutineState extends RoutineDay {
  items: RoutineItem[];
  week: RoutineDay[];
}

export type RoutineOp = "add" | "rename" | "days" | "move" | "remove" | "check" | "uncheck";

export type RoutineRequest =
  | { kind: "routine.list"; date: string }
  | {
      kind: "routine.edit";
      op: RoutineOp;
      name: string;
      date: string;
      to?: string;
      days?: number[];
      index?: number;
    };

export interface RoutineResponseMap {
  "routine.list": RoutineState;
  "routine.edit": RoutineState;
}

export const ROUTINE_KINDS: readonly RoutineRequest["kind"][] = ["routine.list", "routine.edit"];

const ROUTINE_OPS: readonly RoutineOp[] = ["add", "rename", "days", "move", "remove", "check", "uncheck"];

/** Same `YYYY-MM-DD` rule as `data-guards.ts` (kept local: guards import this file). */
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

function isNonEmptyName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Weekdays are 1–7; an empty array is not a schedule. */
function isDayList(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((day) => typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 7)
  );
}

/** 校验一个请求对象（data-guards 调）。 */
export function isRoutineRequest(value: Record<string, unknown>): boolean {
  if (typeof value.date !== "string" || !isIsoDate(value.date)) return false;
  if (value.kind === "routine.list") return true;
  if (value.kind !== "routine.edit") return false;
  if (typeof value.op !== "string" || !(ROUTINE_OPS as readonly string[]).includes(value.op)) return false;
  if (!isNonEmptyName(value.name)) return false;
  switch (value.op) {
    case "add":
      return value.days === undefined || isDayList(value.days);
    case "rename":
      return isNonEmptyName(value.to);
    case "days":
      return isDayList(value.days);
    case "move":
      return typeof value.index === "number" && Number.isInteger(value.index) && value.index >= 0;
    case "check":
    case "uncheck":
    case "remove":
      return true;
    default:
      return false;
  }
}
