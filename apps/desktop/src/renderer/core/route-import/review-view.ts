import type { RouteDiff, RouteShape, RouteShow } from "@shared/route-draft.js";
import { routeImportStrings as s } from "./strings.js";

export interface ReviewItem {
  key: "cycles" | "cycleWeeks" | "recovery" | "deepPerWeek" | "materials";
  label: string;
  value: string;
  line: string | null;
}

export interface RouteReviewView {
  title: string;
  sub: string;
  kept: string | null;
  items: ReviewItem[];
  diff: string[];
  notes: string[];
  problems: string[];
  missed: string[];
  canAccept: boolean;
  shape: RouteShape;
}

type LineKey = "cycles" | "cycleWeeks" | "recovery" | "deepPerWeek";

function lineOf(show: RouteShow, key: LineKey): string | null {
  const value = show.source.lines[key];
  return value === undefined ? null : s.lineAt(String(value));
}

function cyclesItem(show: RouteShow): ReviewItem {
  const active = show.rows.filter((row) => !row.recovery);
  const kept = new Set(show.kept);
  const open = active.filter((row) => !kept.has(row.id));
  let value = s.cyclesValue(active.length);
  const first = open[0];
  if (
    first !== undefined &&
    open.every((row) => row.main.length === first.main.length && row.aux.length === first.aux.length)
  ) {
    value += s.cyclesShape(first.main.length, first.aux.length);
  }
  return { key: "cycles", label: s.itemCycles, value, line: lineOf(show, "cycles") };
}

function materialsItem(show: RouteShow): ReviewItem {
  const materials = show.materials;
  const value =
    materials.length === 0
      ? s.materialsNone
      : s.materialsSome(
          materials.length,
          materials
            .map((item) => (item.title === null ? item.subject : `${item.subject}《${item.title}》`))
            .join("、"),
        );
  return { key: "materials", label: s.itemMaterials, value, line: null };
}

function rangeText(ids: string[]): string {
  const numbered = ids.map((id) => ({ id, n: Number(id.replace(/^C/, "")) }));
  const sorted = [...numbered].sort((a, b) => a.n - b.n);
  const consecutive = sorted.every((item, index) => {
    const prev = sorted[index - 1];
    return prev === undefined || item.n === prev.n + 1;
  });
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!consecutive || first === undefined || last === undefined) return ids.join("、");
  return first === last ? first.id : `${first.id} – ${last.id}`;
}

function listText(items: string[]): string {
  return items.length === 0 ? "无" : items.join("、");
}

function diffLines(diff: RouteDiff): string[] {
  if (diff.same.length === 0 && diff.changed.length === 0 && diff.removed.length === 0)
    return [s.diffNoRoute];
  const lines: string[] = [];
  if (diff.same.length > 0) lines.push(s.diffSame(rangeText(diff.same)));
  for (const item of diff.changed) {
    if (item.main !== null) lines.push(s.diffMain(item.id, listText(item.main.from), listText(item.main.to)));
    if (item.aux !== null) lines.push(s.diffAux(item.id, listText(item.aux.from), listText(item.aux.to)));
  }
  if (diff.added.length > 0) lines.push(s.diffAdded(diff.added.join("、")));
  if (diff.removed.length > 0) lines.push(s.diffRemoved(diff.removed.join("、")));
  return lines;
}

export function routeReviewView(show: RouteShow): RouteReviewView {
  const recovery = show.shape.recovery;
  return {
    title: s.reviewTitle,
    sub: s.reviewSub(show.title, show.source.ref),
    kept: show.kept.length > 0 ? s.keptLine(show.kept.join("、")) : null,
    items: [
      cyclesItem(show),
      {
        key: "cycleWeeks",
        label: s.itemCycleWeeks,
        value: s.weeksValue(show.shape.cycleWeeks),
        line: lineOf(show, "cycleWeeks"),
      },
      {
        key: "recovery",
        label: s.itemRecovery,
        value: recovery === null ? s.recoveryNone : s.recoveryValue(recovery.every, recovery.weeks),
        line: lineOf(show, "recovery"),
      },
      {
        key: "deepPerWeek",
        label: s.itemDeep,
        value: s.deepValue(show.shape.deepPerWeek),
        line: lineOf(show, "deepPerWeek"),
      },
      materialsItem(show),
    ],
    diff: diffLines(show.diff),
    notes: show.notes,
    problems: show.problems,
    missed: show.source.missed,
    canAccept: show.problems.length === 0,
    shape: show.shape,
  };
}
