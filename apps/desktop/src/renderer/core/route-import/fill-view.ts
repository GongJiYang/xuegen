import type { RouteCandidates, RoutePractice, RouteRow, RouteShow } from "@shared/route-draft.js";
import { routeImportStrings as s } from "./strings.js";

type Material = RouteShow["materials"][number];

export interface FillItem {
  subject: string;
  filled: boolean;
  status: string;
}

export interface FillGroup {
  key: string;
  label: string;
  items: FillItem[];
}

export interface FillDetail {
  subject: string;
  role: string;
  material: Material | null;
  estimate: string;
  hasPrev: boolean;
  hasNext: boolean;
}

export interface RouteFillView {
  title: string;
  sub: string;
  order: string[];
  groups: FillGroup[];
  kept: { label: string; subjects: string; materials: string } | null;
  detail: FillDetail | null;
  filled: number;
  total: number;
  canWrite: boolean;
  writeLabel: string;
}

export interface CandidateRow {
  key: string;
  title: string;
  tag: string;
  shelf: string | null;
  ref: string | null;
  registered: boolean;
  selected: boolean;
}

export const PRACTICE_OPTIONS: readonly { value: RoutePractice | null; label: string }[] = [
  { value: "book", label: s.practiceBook },
  { value: "list", label: s.practiceList },
  { value: "tutor", label: s.practiceTutor },
  { value: null, label: s.practiceNone },
];

function openRows(show: RouteShow): RouteRow[] {
  const kept = new Set(show.kept);
  return show.rows.filter((row) => !row.recovery && !kept.has(row.id));
}

function materialFor(show: RouteShow, subject: string): Material | undefined {
  return show.materials.find((item) => item.subject === subject);
}

function fillItem(show: RouteShow, subject: string): FillItem {
  const material = materialFor(show, subject);
  return { subject, filled: material !== undefined, status: material?.title ?? s.todo };
}

function keptView(show: RouteShow): RouteFillView["kept"] {
  if (show.kept.length === 0) return null;
  const kept = new Set(show.kept);
  const subjects: string[] = [];
  for (const row of show.rows) {
    if (row.recovery || !kept.has(row.id)) continue;
    for (const subject of row.main) if (!subjects.includes(subject)) subjects.push(subject);
  }
  const materials = subjects
    .map((subject) => materialFor(show, subject)?.title ?? null)
    .filter((title): title is string => title !== null);
  return {
    label: s.groupKept(show.kept.join("、")),
    subjects: subjects.join("、"),
    materials: materials.join(" · "),
  };
}

function estimateText(material: Material | null, cycle: string | null): string {
  if (material === null) return s.estimatePick;
  if (material.lessons === null) return s.estimateUnknown;
  return s.estimateLessons(material.lessons, material.weeks, material.cycle ?? cycle ?? "");
}

function detailView(
  show: RouteShow,
  open: RouteRow[],
  order: string[],
  current: string | null,
): FillDetail | null {
  if (current === null || !order.includes(current)) return null;
  let cycle: string | null = null;
  let mainRole = false;
  for (const row of open) {
    if (!row.main.includes(current)) continue;
    cycle = row.id;
    mainRole = true;
    break;
  }
  if (cycle === null) {
    for (const row of open) {
      if (!row.aux.includes(current)) continue;
      cycle = row.id;
      break;
    }
  }
  const index = order.indexOf(current);
  return {
    subject: current,
    role: cycle === null ? "" : mainRole ? s.roleMain(cycle) : s.roleAux(cycle),
    material: materialFor(show, current) ?? null,
    estimate: estimateText(materialFor(show, current) ?? null, cycle),
    hasPrev: index > 0,
    hasNext: index >= 0 && index < order.length - 1,
  };
}

export function routeFillView(show: RouteShow, current: string | null): RouteFillView {
  const open = openRows(show);
  const order: string[] = [];
  for (const row of open) {
    for (const subject of [...row.main, ...row.aux]) if (!order.includes(subject)) order.push(subject);
  }
  const groups: FillGroup[] = [];
  for (const row of open) {
    groups.push({
      key: `${row.id}-main`,
      label: s.groupMain(row.id),
      items: row.main.map((subject) => fillItem(show, subject)),
    });
    if (row.aux.length > 0) {
      groups.push({
        key: `${row.id}-aux`,
        label: s.groupAux(row.id),
        items: row.aux.map((subject) => fillItem(show, subject)),
      });
    }
  }
  const filled = order.filter((subject) => materialFor(show, subject) !== undefined).length;
  const total = order.length;
  return {
    title: s.fillTitle,
    sub: s.fillSub(total, filled),
    order,
    groups,
    kept: keptView(show),
    detail: detailView(show, open, order, current),
    filled,
    total,
    canWrite: filled > 0,
    writeLabel: s.write(filled),
  };
}

export function candidateRows(
  found: RouteCandidates,
  material: Material | null,
): { rows: CandidateRow[]; empty: string | null } {
  if (found.items.length === 0) return { rows: [], empty: found.reason };
  const rows = found.items.map((item) => ({
    key: item.shelf ?? item.ref ?? item.title,
    title: item.title,
    tag:
      item.registered && item.hasToc
        ? s.tagShelfToc(item.lessons)
        : item.registered
          ? s.tagShelfNoToc
          : s.tagFile,
    shelf: item.shelf,
    ref: item.ref,
    registered: item.registered,
    selected:
      material !== null &&
      ((item.shelf !== null && item.shelf === material.shelf) ||
        (item.ref !== null && item.ref === material.ref)),
  }));
  return { rows, empty: null };
}

function cycleItems(view: RouteFillView, cycle: string): FillItem[] {
  return view.groups
    .filter((group) => group.key.slice(0, group.key.lastIndexOf("-")) === cycle)
    .flatMap((group) => group.items);
}

function firstPending(items: FillItem[]): string | null {
  const pending = items.find((item) => !item.filled);
  return (pending ?? items[0])?.subject ?? null;
}

export function firstSubject(view: RouteFillView, cycle: string | null): string | null {
  if (cycle !== null) {
    const items = cycleItems(view, cycle);
    if (items.length > 0) return firstPending(items);
  }
  const filled = new Set(
    view.groups
      .flatMap((group) => group.items)
      .filter((item) => item.filled)
      .map((item) => item.subject),
  );
  const pending = view.order.find((subject) => !filled.has(subject));
  return pending ?? view.order[0] ?? null;
}
