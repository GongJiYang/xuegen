/**
 * The 总控面板 view models (PANEL-PLAN, `docs/desktop/PANEL-PLAN.md`): the six
 * status tiles, the 书房 rows, and the unplanned-material list.
 *
 * Pure functions — `today` arrives as an argument, nothing here reads a clock or
 * makes a request. The day and week come in already built by `buildDay` /
 * `buildWeek`, and the Anki count comes from `ankiDueCount`, so the same fact is
 * never counted a second way. A null input means that channel is still reading:
 * the matching tile returns empty strings for the skin to draw a loading state.
 */

import type { CardsStats, CycleOverview, ShelfListItem, SubjectsOverview } from "@shared/data-protocol.js";
import type { RoutineState } from "@shared/routine.js";
import { strings } from "../strings.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";
import { compareText } from "../../../shared/text-order.js";
import type { PlanDay, PlanWeek } from "./planbook.js";
import { routineStrings } from "./routine-strings.js";

export interface PanelTile {
  key: "cycle" | "today" | "week" | "shelf" | "routine" | "cards";
  value: string;
  sub: string;
  warn: boolean;
}

export interface PanelTilesInput {
  today: string;
  overview: CycleOverview | null;
  day: PlanDay | null;
  week: PlanWeek | null;
  shelf: ShelfListItem[] | null;
  routine: RoutineState | null;
  cards: CardsStats | null;
}

function loading(key: PanelTile["key"]): PanelTile {
  return { key, value: "", sub: "", warn: false };
}

function cycleTile(overview: CycleOverview | null): PanelTile {
  if (overview === null) return loading("cycle");
  const cycle = overview.cycle;
  if (cycle === null) return { key: "cycle", value: strings.panel.tileNoCycle, sub: "", warn: false };
  return {
    key: "cycle",
    value: strings.panel.tileCycle(cycle.cycle, cycle.week),
    sub: strings.panel.tileCycleSub(cycle.end),
    warn: false,
  };
}

function todayTile(day: PlanDay | null): PanelTile {
  if (day === null) return loading("today");
  // `day.items` never holds an Anki row — the count lives in `day.ankiDue`.
  const done = day.items.filter((item) => item.mark === "done").length;
  const typeName = day.type === null ? "" : strings.cycle.dayType[day.type];
  const verifying = day.items.filter(
    (item) => item.lane === "main" && item.id === null && item.mark !== "done",
  );
  const next = day.items.find((item) => item.lane === "main" && item.mark !== "done");
  const pending = day.items.some((item) => item.mark !== "done");
  const sub =
    day.type === "整合" && verifying.length > 0
      ? strings.panel.tileTodayVerify(typeName, verifying.length)
      : next
        ? strings.panel.tileTodaySub(typeName, next.short || next.text)
        : pending
          ? typeName
          : strings.panel.tileAllDone;
  return { key: "today", value: strings.panel.tileItems(done, day.items.length), sub, warn: false };
}

function weekTile(week: PlanWeek | null): PanelTile {
  if (week === null) return loading("week");
  const items = week.days.flatMap((day) => day.items);
  const done = items.filter((item) => item.mark === "done").length;
  return {
    key: "week",
    value: strings.panel.tileItems(done, items.length),
    sub: strings.panel.tileWeekLeft(items.length - done),
    warn: false,
  };
}

function shelfTile(shelf: ShelfListItem[] | null, overview: CycleOverview | null): PanelTile {
  if (shelf === null || overview === null) return loading("shelf");
  const reading = shelf.filter((item) => item.status === "reading").length;
  const guides = overview.courses.filter((course) => course.role === "aux").length;
  // The planned book being read: its projected end, a plain date (panel v2).
  const planned = shelf.find(
    (item) => item.slot === "planned" && item.status === "reading" && item.end !== "",
  );
  return {
    key: "shelf",
    value: strings.panel.tileShelf(reading + guides),
    sub: planned ? strings.panel.tileShelfEnd(planned.short, planned.end) : "",
    warn: false,
  };
}

function routineTile(routine: RoutineState | null): PanelTile {
  if (routine === null) return loading("routine");
  const due = routine.due.length;
  if (due === 0) return { key: "routine", value: "", sub: routineStrings.tileSub, warn: false };
  const done = routine.due.filter((name) => routine.done.includes(name)).length;
  return { key: "routine", value: `${done}/${due}`, sub: routineStrings.tileSub, warn: false };
}

function cardsTile(cards: CardsStats | null): PanelTile {
  if (cards === null) return loading("cards");
  return {
    key: "cards",
    value: strings.panel.tileCards(cards.unsynced),
    sub:
      cards.broken > 0
        ? strings.panel.tileCardsBroken(cards.total, cards.broken)
        : strings.panel.tileCardsSub(cards.total, cards.decks.length),
    warn: cards.broken > 0,
  };
}

/** The six status tiles, in the order the 状态格 shows them. */
export function panelTiles(input: PanelTilesInput): PanelTile[] {
  return [
    cycleTile(input.overview),
    todayTile(input.day),
    weekTile(input.week),
    shelfTile(input.shelf, input.overview),
    routineTile(input.routine),
    cardsTile(input.cards),
  ];
}

export interface ShelfRow {
  kind: "book" | "guide";
  slug: string;
  short: string;
  title: string;
  mode: "after-self" | "self" | "guide";
  done: number;
  total: number;
  unit: "段" | "节";
  meta: string;
  warn: boolean;
  status: "reading" | "paused" | "queued";
  target: string | null;
  /** 读法（reading-redesign-1203 ①）：跟课读的书不进这些行。 */
  readMode: "self" | "proxy";
  cards: "on" | "off";
  /** 第一行右边的进度字：自己读「0 / 26 段」，代读「要点 2 / 12 段」。 */
  progress: string;
  /** 最后一段已写要点的段号；没写过为 null（代读书「看要点」打开它）。 */
  lastDigest: number | null;
  /** 科目 slug（shelf.list 的 subject；导读行取课程的 subject）；没有为 null。 */
  subject: string | null;
  /** 书房页一行状态：进度 + 节奏 / 预计读完，不含做卡（12-07）。 */
  line: string;
}

export interface CourseShelfRow {
  slug: string;
  short: string;
  title: string;
  unread: number;
  meta: string;
  subject: string | null;
}

export interface ShelfRowsInput {
  today: string;
  shelf: ShelfListItem[];
  overview: CycleOverview;
  week: PlanWeek | null;
}

/** The queued book's predecessor in the planned queue: the occupying book (in
 * progress or paused), else the previous queued book — the chain `queueEnds`
 * projects onto. */
function queuedAfter(shelf: ShelfListItem[]): Map<string, string> {
  const planned = shelf
    .filter((item) => item.slot === "planned" && item.status !== "done")
    .sort(
      (left, right) => (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER),
    );
  const after = new Map<string, string>();
  let previous = planned.find((item) => item.status === "reading" || item.status === "paused") ?? null;
  for (const item of planned.filter((book) => book.status === "queued")) {
    if (previous !== null) after.set(item.slug, previous.short);
    previous = item;
  }
  return after;
}

/** A shelf book still on the board — `done` books never get a row. */
type ShelfBook = ShelfListItem & { status: "reading" | "paused" | "queued" };

function bookRow(
  item: ShelfBook,
  afterSelf: boolean,
  after: Map<string, string>,
  overview: CycleOverview,
): ShelfRow {
  const guided = item.slot === "guided";
  const readMode = item.mode === "proxy" ? "proxy" : "self";
  const unit = guided ? "节" : "段";
  const days = guided ? (overview.cycle?.subjectDays[item.subject ?? ""] ?? []) : [];
  const readDay =
    item.status !== "reading"
      ? ""
      : item.days
        ? shelfReadingStrings.days(item.days, readMode === "proxy")
        : guided
          ? days.join("、")
          : shelfReadingStrings.days(null, readMode === "proxy");
  const mainMeta =
    item.status === "paused"
      ? strings.panel.bookPaused(item.position)
      : item.status === "queued"
        ? strings.panel.bookQueued(after.get(item.slug) ?? null, item.end)
        : guided
          ? strings.panel.guideMeta([], item.end)
          : strings.panel.bookMeta(item.end, item.target);
  const meta = [readDay, mainMeta, shelfReadingStrings.cardsState(item.cards === "on")]
    .filter((part) => part !== "")
    .join(" · ");
  const progress =
    readMode === "proxy"
      ? shelfReadingStrings.digestProgress(item.digests.length, item.total)
      : `${item.position} / ${item.total} ${unit}`;
  return {
    kind: "book",
    slug: item.slug,
    short: item.short,
    title: item.title,
    mode: guided ? "guide" : afterSelf ? "after-self" : "self",
    done: item.position,
    total: item.total,
    unit,
    meta,
    warn: false,
    status: item.status,
    target: item.target,
    readMode,
    cards: item.cards,
    progress,
    lastDigest: item.digests.length > 0 ? Math.max(...item.digests) : null,
    subject: item.subject ?? null,
    line: [readDay, progress, mainMeta].filter((part) => part !== "").join(" · "),
  };
}

function guideRow(course: CycleOverview["courses"][number], overview: CycleOverview): ShelfRow {
  const days = overview.cycle?.subjectDays[course.subject] ?? [];
  const progress = `${course.done} / ${course.total} 节`;
  return {
    kind: "guide",
    slug: course.slug,
    short: course.name,
    title: course.name,
    mode: "guide",
    done: course.done,
    total: course.total,
    unit: "节",
    meta: strings.panel.guideMeta(days, course.end ?? ""),
    warn: false,
    status: "reading",
    target: null,
    readMode: "self",
    cards: "off",
    progress,
    lastDigest: null,
    subject: course.subject,
    line: [progress, strings.panel.guideMeta(days, course.end ?? "")].join(" · "),
  };
}

/**
 * The 书房 rows: reading books first, then the aux courses as 带读 rows, then
 * paused books, then the queue. A book is `after-self` when this week's plan
 * carries an 讲后读 lane for it, or it already has 讲后读 pages logged.
 */
export function shelfRows(input: ShelfRowsInput): ShelfRow[] {
  const after = queuedAfter(input.shelf);
  const afterLane = new Set(
    (input.week?.days ?? []).flatMap((day) =>
      day.items.flatMap((item) => (item.lane === "after" && item.slug !== null ? [item.slug] : [])),
    ),
  );
  const book = (item: ShelfBook): ShelfRow =>
    bookRow(item, afterLane.has(item.slug) || item.coreRead.length > 0, after, input.overview);
  const guides = input.overview.courses
    .filter((course) => course.role === "aux")
    .map((course) => guideRow(course, input.overview));
  const books = input.shelf.filter(
    (item): item is ShelfBook => item.status !== "done" && item.mode !== "course",
  );
  return [
    ...books.filter((item) => item.status === "reading").map(book),
    ...guides,
    ...books.filter((item) => item.status === "paused").map(book),
    ...books.filter((item) => item.status === "queued").map(book),
  ];
}

/** 主课教材（跟课读）小节：mode course 且没读完的书，按 short 排；meta 是 courseUnread。 */
export function courseShelfRows(shelf: ShelfListItem[]): CourseShelfRow[] {
  return shelf
    .filter((item) => item.mode === "course" && item.status !== "done")
    .map((item) => {
      const unread = item.afterReads.filter((row) => !row.done).length;
      return {
        slug: item.slug,
        short: item.short,
        title: item.title,
        unread,
        meta: shelfReadingStrings.courseUnread(unread),
        subject: item.subject ?? null,
      };
    })
    .sort((left, right) => compareText(left.short, right.short));
}

export interface UnplannedMaterial {
  subject: string;
  subjectTitle: string;
  title: string;
  type: string;
  role: string;
}

/** Every material still marked ◌ (未制定计划), in subject order. */
/**
 * A material's book title for display: the title the page wrote, minus any
 * trailing parenthetical that opens with a source path in backticks
 * (「（`raw/…`）」, 「（`raw/…`，1312 页，…）」), which is a file note, not part of
 * the name.
 */
export function bookTitle(raw: string): string {
  return raw
    .replace(/\s*[（(]\s*`[^`]*`[^）)]*[）)]\s*$/, "")
    .replace(/\s*`[^`]*`\s*$/, "")
    .trim();
}

export function unplannedMaterials(subjects: SubjectsOverview): UnplannedMaterial[] {
  return subjects.subjects.flatMap((subject) =>
    subject.materials
      .filter((material) => material.mark === "none")
      .map((material) => ({
        subject: subject.slug,
        subjectTitle: subject.title,
        title: bookTitle(material.title),
        type: material.type,
        role: material.role,
      })),
  );
}
