/**
 * The session list: transcript summaries folded into rows grouped by day.
 *
 * `sessionGroups` is pure — the main process reports `SessionMeta`s and the
 * caller supplies everything time- or settings-dependent in `ctx`, so the same
 * grouping feeds both the title popover and the calendar's 「这天的会话」.
 */

import type { CycleLesson, SessionMeta } from "@shared/data-protocol.js";
import type { CourseLessonSessions, SessionRole } from "@shared/protocol.js";
import { strings } from "../strings.js";
import { isoDate } from "../format.js";
import { isCourseSessionAction } from "@shared/session-actions.js";
import { splitActionMarker, splitPreface, type ActionKind } from "../chat/action-marker.js";
import { splitStyleTag } from "../chat/style-prefix.js";
import { bookStrings } from "../shelf-book/strings.js";
import { domainQuestion } from "./domain.js";
import { localDayOf } from "./session-freshness.js";
import { lessonIdOfSession } from "./lesson-sessions.js";
import { lessonIdFromPreface, lessonIdFromTitle } from "./session-lesson.js";
import { courseByTextName, type NamedSubjectRow } from "../nav/name-match.js";

/** One session row as the list shows it. */
export interface SessionRow {
  file: string;
  /** 「09:12」 local time. */
  time: string;
  kind: "course" | "control" | "free" | "domain" | "book";
  /** Course slug when known (opening it switches to that course); a 领域 row carries the subject id here; else null. */
  slug: string | null;
  /** 「离散」 for a course, 「总控」 / 「自由」 / 「问这门课」 otherwise. */
  tag: string;
  title: string;
  /** 问答会话（domain）的第一句问题（去掉标记和前缀）；别的会话为 null。 */
  question: string | null;
  count: number;
  current: boolean;
}

export interface SessionGroup {
  date: string;
  label: string;
  rows: SessionRow[];
}

export interface SessionListContext {
  current: string | null;
  /** `YYYY-MM-DD` local. */
  today: string;
  /** `new Date().getTimezoneOffset()`. */
  tzOffsetMinutes: number;
  /** `Object.values(settings.controlSessions)`. */
  controlFiles: string[];
  /** `settings.courseSessions` (slug → file). */
  courseSessions: Record<string, string>;
  courseLessonSessions?: Record<string, CourseLessonSessions> | undefined;
  /** `settings.bookSessions` (书页 slug → file). */
  bookSessions: Record<string, string>;
  /** `settings.bookShorts` (书页 slug → 书短名；书页没了时的兜底). */
  bookShorts: Record<string, string>;
  /** `bookShorts(shelf.list)`：书页当下的短名（优先于 `bookShorts`）。 */
  liveBookShorts: Record<string, string>;
  /** slug → 短名（cycle month 的 names；没有时用课程标题）. */
  courseNames: Record<string, string>;
  /** cycle month 的 lessons（可空对象）. */
  lessons: Record<string, CycleLesson[]>;
  subjectNames?: Readonly<Record<string, string>> | undefined;
  subjects?: readonly NamedSubjectRow[] | null | undefined;
}

/** A row title is at most this long, with 「…」 past it. */
const TITLE_MAX = 30;

/** 11-15 以前的标记带这个前缀（现在的标记只带科目名）。 */
const LEGACY_DOMAIN_PREFIX = "领域 · ";

const pad = (value: number): string => String(value).padStart(2, "0");

/** Local `HH:MM` of an epoch-ms instant (same clock math as `localDayOf`). */
function localTimeOf(epochMs: number, tzOffsetMinutes: number): string {
  const local = new Date(epochMs - tzOffsetMinutes * 60_000);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}

/** The day before a `YYYY-MM-DD`, or the input when it is not a date. */
function previousDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return isoDate(new Date(y, m - 1, d - 1));
}

/** The first line of a message body, without a leading `/skill:` command. */
function firstLine(body: string): string {
  const line = (body.split("\n", 1)[0] ?? "").replace(/^\/skill:\S+\s*/, "").trim();
  return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX)}…` : line;
}

/** The slug a transcript belongs to, remembered in settings or carried by its opening action marker. */
function slugOf(meta: SessionMeta, markerSlug: string | null, ctx: SessionListContext): string | null {
  if (markerSlug) return markerSlug;
  const remembered = Object.entries(ctx.courseSessions).find(([, file]) => file === meta.file)?.[0];
  // Sessions opened before the action marker existed still name their course file.
  if (remembered) return remembered;
  const mapped = Object.entries(ctx.courseLessonSessions ?? {}).find(([, entry]) =>
    Object.values(entry.lessons).includes(meta.file),
  )?.[0];
  if (mapped !== undefined) return mapped;
  // Only an opening (开始今天的… / 继续 …) names its own course file; other prompts may mention others.
  const body = splitStyleTag(meta.firstUser).body;
  if (!body.startsWith("开始今天的") && !body.startsWith("继续 ")) return null;
  return /\/wiki\/courses\/([a-z0-9-]+)\.md/.exec(body)?.[1] ?? null;
}

/**
 * The pin split into its course short name and its lesson id.
 *
 * 「离散 D2」→ head「离散」, id「D2」; 「C 语言 D1」→ head「C 语言」, id「D1」 (a short
 * name may itself contain a space, so the id — not the first word — splits it).
 * A pin with no id at the end falls back to the first word as the short name.
 */
function pinParts(pin: string): { head: string; id: string } {
  const lesson = lessonIdFromTitle(pin);
  if (lesson !== null && pin.endsWith(lesson)) {
    return { head: pin.slice(0, pin.length - lesson.length).trim() || lesson, id: lesson };
  }
  const [first = ""] = pin.split(/\s/, 1);
  return { head: first, id: pin.slice(first.length).trim() || pin };
}

function lessonIdToken(text: string | undefined): string | null {
  if (text === undefined) return null;
  const ordinal = /^\s*(第\s*\d+\s*讲)(?=$|[\s（(：:·、，,。])/u.exec(text)?.[1];
  if (ordinal !== undefined) return ordinal;
  return lessonIdFromTitle(text);
}

function promptLessonId(body: string): string | null {
  const today = /今天这节[：:]\s*([^\n（(。，,]+)/u.exec(body)?.[1];
  if (today !== undefined) {
    const id = lessonIdToken(today);
    if (id !== null) return id;
  }
  const at = body.indexOf("下次起点");
  if (at >= 0) {
    const tail = body.slice(at);
    const found =
      /(?:^|[：:（(）)\s])(第\s*\d+\s*讲|(?:R\d+-)?D\d+)(?=\s|[（(：:·、，,]|$)/u.exec(tail)?.[1] ?? null;
    if (found !== null) {
      const id = lessonIdToken(found);
      if (id !== null) return id;
    }
  }
  const from = /从\s+([^\n。，,]+?)(?:（[^）]*）|\([^)]*\))?\s*开始/u.exec(body)?.[1];
  return lessonIdToken(from);
}

/** A lesson by course + id, first on its own day and then across every loaded date. */
export function findLesson(
  ctx: SessionListContext,
  slug: string,
  id: string,
  date: string,
): CycleLesson | undefined {
  const onDay = ctx.lessons[date]?.find((item) => item.course === slug && item.id === id);
  if (onDay !== undefined) return onDay;
  for (const lessons of Object.values(ctx.lessons)) {
    const found = lessons.find((item) => item.course === slug && item.id === id);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Two months' lessons: the earlier month first, a shared date's rows concatenated. */
export function mergeLessons(
  earlier: Record<string, CycleLesson[]>,
  later: Record<string, CycleLesson[]>,
): Record<string, CycleLesson[]> {
  const merged: Record<string, CycleLesson[]> = { ...earlier };
  for (const [date, lessons] of Object.entries(later)) {
    merged[date] = [...(merged[date] ?? []), ...lessons];
  }
  return merged;
}

/** The `YYYY-MM` before a `YYYY-MM`, or the input when it is not a month. */
export function previousMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  if (!year || !number) return month;
  if (number === 1) return `${year - 1}-12`;
  return `${year}-${String(number - 1).padStart(2, "0")}`;
}

/** The guard role a row's session opens with (see `SessionRole` in shared/protocol). */
export function roleOfRow(row: SessionRow | undefined): SessionRole {
  if (row?.kind === "control") return { kind: "control" };
  if (row?.kind === "course" && row.slug !== null) return { kind: "course", slug: row.slug };
  // 领域会话重开仍是只读的 domain（slug 位上是科目 id）；认不出科目按 free。
  if (row?.kind === "domain" && row.slug !== null) return { kind: "domain", subject: row.slug };
  // 书的会话重开仍是书的会话；slug 是书页 slug。
  if (row?.kind === "book" && row.slug !== null) return { kind: "book", slug: row.slug };
  // A transcript nothing identifies (总控/course lists not loaded, or a plain
  // question) must not inherit 总控's permissions: everything unknown is free.
  return { kind: "free" };
}

/** The row title, per the list's rules: 总控 = 今日简报, course = 课次 + 内容, free = first line. */
function rowTitle(
  meta: SessionMeta,
  kind: SessionRow["kind"],
  slug: string | null,
  body: string,
  preface: string,
  date: string,
  ctx: SessionListContext,
  action: ActionKind | null,
  courseTitle: string | null,
): string {
  if (kind === "control") return strings.sessions.controlTitle;
  // 书的会话先看书页当下的短名，再看设置里记下的（书页没了仍能显示旧名；第一句是
  // 陪读 / 写要点时标记里没有书短名）；两者都没有（第一句还没发的新会话）才落成「书」。
  if (kind === "book") {
    const live = slug === null ? undefined : ctx.liveBookShorts[slug];
    if (live !== undefined && live !== "") return live;
    const remembered = slug === null ? undefined : ctx.bookShorts[slug];
    if (remembered !== undefined && remembered !== "") return remembered;
    return courseTitle && courseTitle !== "" ? courseTitle : bookStrings.tag;
  }
  // 领域 rows name the subject, not the prompt that opened them.
  if (kind === "domain") {
    const prefixes = [strings.domain.tabTitle(""), LEGACY_DOMAIN_PREFIX];
    if (courseTitle === null || courseTitle === "") return strings.actions.domain;
    // Markers written before 11-15 already carried 「领域 · 」; strip it so the
    // label is never doubled.
    const prefix = prefixes.find((candidate) => courseTitle.startsWith(candidate));
    const title = prefix === undefined ? courseTitle : courseTitle.slice(prefix.length);
    return strings.domain.tabTitle(title);
  }
  if (kind === "course" && slug !== null) {
    const mapped = lessonIdOfSession(ctx.courseLessonSessions, slug, meta.file, date);
    if (mapped !== null) {
      const lesson = findLesson(ctx, slug, mapped, date);
      return lesson ? `${mapped} ${lesson.content}` : mapped;
    }
  }
  if (kind === "course" && meta.pin !== null) {
    const id =
      (action === "ahead" ? lessonIdFromPreface(preface) : null) ?? promptLessonId(body) ?? pinParts(meta.pin).id;
    const lesson = slug === null ? undefined : findLesson(ctx, slug, id, date);
    return lesson ? `${id} ${lesson.content}` : id;
  }
  if (kind === "course") {
    const opening = body.startsWith("开始今天的") || body.startsWith("继续 ");
    const id = action === "ahead" ? lessonIdFromPreface(preface) : opening ? promptLessonId(body) : null;
    if (id !== null) {
      const lesson = slug === null ? undefined : findLesson(ctx, slug, id, date);
      return lesson ? `${id} ${lesson.content}` : id;
    }
    // No 今日要点 yet: name the opening action instead of echoing the prompt.
    if (action) return strings.actions[action];
    if (body.startsWith("开始今天的")) return strings.actions.open;
    if (body.startsWith("继续 ")) return strings.actions.resume;
  }
  return firstLine(body) || strings.sessions.empty;
}

function rowOf(meta: SessionMeta, ctx: SessionListContext): SessionRow {
  const date = localDayOf(meta.startedAt, ctx.tzOffsetMinutes);
  const first = splitStyleTag(meta.firstUser).body;
  const preface = splitPreface(first).preface ?? first;
  const marker = splitActionMarker(preface);
  const control = ctx.controlFiles.includes(meta.file);
  // 领域标记的 slug 位是科目 id，不是课程 slug——不当成课程行（否则重开会拿到
  // 课程角色的写权限）。
  const domain = marker.action === "domain";
  // A book session is marked by its first message, or already remembered in
  // settings before that first message went out.
  const bookMarked = marker.action === "book";
  const bookFileSlug =
    Object.entries(ctx.bookSessions).find(([, file]) => file === meta.file)?.[0] ?? null;
  const book = bookMarked || bookFileSlug !== null;
  // Only a course action marker names a course; 代读 / 陪读 `ask` / `accompany`
  // markers also carry a book slug in the second slot and must stay free.
  const courseSlug = isCourseSessionAction(marker.action) ? marker.slug : null;
  const slug = control ? null : domain ? marker.slug : book ? (bookMarked ? marker.slug : bookFileSlug) : slugOf(meta, courseSlug, ctx);
  const kind: SessionRow["kind"] = control
    ? "control"
    : domain
      ? "domain"
      : book
        ? "book"
        : slug !== null || meta.pin !== null
          ? "course"
          : "free";
  const pin = meta.pin === null ? null : pinParts(meta.pin);
  const resolvedSlug =
    slug === null && kind === "course" && pin !== null && (ctx.subjects !== undefined || ctx.subjectNames !== undefined)
      ? courseByTextName(pin.head, {
          courseNames: ctx.courseNames,
          subjectNames: ctx.subjectNames,
          subjects: ctx.subjects,
        })
      : slug;
  const tag =
    kind === "control"
      ? strings.sessions.control
      : kind === "domain"
        ? strings.actions.domain
        : kind === "book"
          ? bookStrings.tag
          : kind === "free"
            ? strings.sessions.free
            : resolvedSlug !== null
              ? (ctx.courseNames[resolvedSlug] ?? (pin !== null ? pin.head : resolvedSlug))
              : pin !== null
                ? pin.head
                : "";
  return {
    file: meta.file,
    time: localTimeOf(meta.startedAt, ctx.tzOffsetMinutes),
    kind,
    slug: resolvedSlug,
    tag,
    title: rowTitle(meta, kind, resolvedSlug, marker.body, preface, date, ctx, marker.action, marker.courseTitle),
    // A 领域 row's own words: what the learner asked first. Sessions opened before
    // 11-15 only carried 「打开」, and `domainQuestion` answers null for them.
    question:
      kind === "domain"
        ? firstLine(domainQuestion(marker.body, marker.slug, marker.courseTitle) ?? "") || null
        : null,
    count: meta.count,
    current: meta.file === ctx.current,
  };
}

/** 「今天 · 11-08 周日」 / 「昨天 · …」 / 「11-06 周五」, weekday from the shared table. */
function groupLabel(date: string, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday =
    strings.calendar.weekday[(new Date(y ?? 2000, (m ?? 1) - 1, d ?? 1).getDay() + 6) % 7] ?? "";
  const base = `${date.slice(5)} 周${weekday}`;
  if (date === today) return `${strings.sessions.today} · ${base}`;
  if (date === previousDay(today)) return `${strings.sessions.yesterday} · ${base}`;
  return base;
}

/**
 * Rows grouped by local day, newest first inside and across groups.
 *
 * A transcript is 总控 when it is a remembered control session; otherwise a
 * course session when its opening marker or the remembered map names a course,
 * or when an assistant pin gives it a 「今日要点 · X」 title; otherwise free.
 */
export function sessionGroups(metas: SessionMeta[], ctx: SessionListContext): SessionGroup[] {
  const sorted = [...metas].sort((a, b) => b.startedAt - a.startedAt);
  const groups: SessionGroup[] = [];
  for (const meta of sorted) {
    const date = localDayOf(meta.startedAt, ctx.tzOffsetMinutes);
    let group = groups[groups.length - 1];
    if (!group || group.date !== date) {
      group = { date, label: groupLabel(date, ctx.today), rows: [] };
      groups.push(group);
    }
    group.rows.push(rowOf(meta, ctx));
  }
  return groups;
}
