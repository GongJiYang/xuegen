/**
 * The sidebar's 科目 folders: course / domain sessions filed under a subject,
 * user folders layered on top, and everything unidentified in 「其他」.
 *
 * Pure and clock-free: the caller passes the session groups, today's course
 * tabs, the course list and the subject sink from the 总控 panel.
 */

import type { CourseLessonSessions } from "@shared/protocol.js";
import type { SessionsView } from "../../skins/contract.js";
import type { SidebarCourse } from "./sidebar-view.js";
import { compareText } from "../../../shared/text-order.js";
import { navStrings } from "./strings.js";
import { coursesByTag } from "./course-by-tag.js";
import {
  lessonContentOf,
  shortTopic,
  type CourseTodayMap,
} from "../board/course-today.js";
import { lessonIdOfSession } from "../board/lesson-sessions.js";
import { splitLessonTitle } from "../board/session-lesson.js";
import {
  todayRowsByFolder,
  type CanvasHomeInput,
  type CourseRowInput,
  type FolderToday,
  type SessionDetail,
} from "./folder-today.js";

/** Structurally the DomainsSink the 总控 panel sends; core names it without a skin import. */
export interface DomainSource {
  domains: { id: string; title: string; courses?: string[] }[];
  open(id: string): void;
}

export interface FolderRow {
  file: string;
  title: string;
  time: string;
  current: boolean;
  /** The lesson id parsed from a course row's title, e.g. "D4"; null for non-course rows. */
  lesson: string | null;
  /** 「MM-DD」 of the session group. */
  date: string;
  /** Short lesson topic, e.g. "抽象机语义"; "" when the title names none. */
  topic: string;
  /** 书的会话行（侧栏前面画书本图标）。 */
  book?: boolean;
  /** #196: 学根在这个会话里等你答话。 */
  waiting?: boolean | undefined;
  busy: boolean;
}

export interface Folder {
  /** "subject:<id>" | "course:<slug>" | "custom:<id>" | "past-control" | "other" */
  key: string;
  name: string;
  custom: boolean;
  /** Newest first, as the session groups arrive. */
  rows: FolderRow[];
  /** The subject's first course row (see `todayRows`); kept for callers that take one. */
  today: FolderToday | null;
  /** 今天这节 / 下一节的课程行：同一科目两门课各自一行（#492）。 */
  todayRows?: FolderToday[];
  dot: "today" | "none";
  /** #196: 这一组里任一会话在等答话。 */
  waiting: boolean;
}

export interface CustomFolder {
  id: string;
  name: string;
  files: string[];
}

export interface BuildFoldersInput extends CanvasHomeInput {
  groups: SessionsView["groups"];
  courses: SidebarCourse[];
  courseRows: CourseRowInput[];
  domains: DomainSource | null;
  custom: CustomFolder[];
  /** `YYYY-MM-DD` of today, for placing today's 总控 row; defaults to the newest group's day. */
  today?: string;
  /** 书页 slug → 科目 id（shelf.list 的 subject；#309）；不知道或没有科目为 null。 */
  bookSubjects?: Record<string, string | null>;
  canvasSubjects?: readonly string[] | null;
  /** 会话文件 → 待答的问题（#196），来自 `usePendingAsks()`。 */
  pending?: Record<string, string>;
  busyFiles?: readonly string[];
  courseFiles?: Readonly<Record<string, string>>;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  courseToday?: CourseTodayMap | null | undefined;
}

/** The lesson part of a course label: after its last space, or the whole label. */
export function lessonOnly(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? label : label.slice(cut + 1);
}

export { shortTopic };
export { lessonPart } from "./folder-today.js";
export type { FolderToday };

/** The part of a course label before its parenthetical edition hint. */
function shortName(label: string): string {
  const cut = [label.indexOf("（"), label.indexOf("(")].filter((index) => index >= 0);
  const first = cut.length === 0 ? label.length : Math.min(...cut);
  return label.slice(0, first).trim() || label.trim();
}

/** The subject that links this course slug, else whose title matches the course name (or is its prefix). */
export function subjectFor(
  slug: string,
  name: string,
  domains: { readonly domains: readonly { id: string; title: string; courses?: string[] }[] } | null,
): { id: string; title: string } | null {
  if (domains === null) return null;
  const linked = domains.domains.find((domain) => domain.courses?.includes(slug) === true);
  if (linked !== undefined) return linked;
  const matches = domains.domains.filter((domain) => name === domain.title || name.startsWith(domain.title));
  // A longer title is the more specific match when one subject is a prefix of another.
  matches.sort((a, b) => b.title.length - a.title.length);
  return matches[0] ?? null;
}

interface FolderDraft {
  key: string;
  name: string;
  custom: boolean;
  subjectId: string | null;
  rows: FolderRow[];
}

interface RowMeta {
  date: string;
  kind: string;
  slug: string | null;
}

export function buildFolders(input: BuildFoldersInput): Folder[] {
  const { domains, custom } = input;
  const canvasSubjects = new Set(input.canvasSubjects ?? []);
  const pending = input.pending ?? {};
  const busyFiles = input.busyFiles ?? [];
  const drafts = new Map<string, FolderDraft>();
  const rowMeta = new Map<string, RowMeta>();
  const todayDate = input.today ?? input.groups[0]?.date ?? "";
  const courseLabels = new Map(input.courseRows.map((row) => [row.slug, row.label]));
  const sessionDetails = new Map<string, SessionDetail>();

  function draft(key: string, name: string, customFolder: boolean, subjectId: string | null): FolderDraft {
    const found = drafts.get(key);
    if (found !== undefined) return found;
    const next: FolderDraft = { key, name, custom: customFolder, subjectId, rows: [] };
    drafts.set(key, next);
    return next;
  }

  // Subjects need a folder for their sessions and today's lesson; empty ones are
  // dropped when the folders are filtered, unless a user folder.
  for (const domain of domains?.domains ?? []) {
    draft(`subject:${domain.id}`, domain.title, false, domain.id);
  }

  // A course's sessions file under its subject, or under its own folder when no
  // subject owns that name.
  const courseTarget = new Map<string, string>();
  function targetForCourse(slug: string, fallbackTag: string): string {
    const cached = courseTarget.get(slug);
    if (cached !== undefined) return cached;
    const name = shortName(courseLabels.get(slug) ?? fallbackTag ?? slug);
    const subject = subjectFor(slug, name, domains);
    const key = subject !== null ? `subject:${subject.id}` : `course:${slug}`;
    draft(key, subject !== null ? subject.title : name, false, subject?.id ?? null);
    courseTarget.set(slug, key);
    return key;
  }

  // A course needs a folder for its sessions or today's lesson; empty ones are
  // dropped by the filter below.
  for (const row of input.courseRows) {
    targetForCourse(row.slug, row.label);
  }

  // User folders exist even when empty; they claim their files before subjects.
  const claimedBy = new Map<string, string>();
  for (const folder of custom) {
    draft(`custom:${folder.id}`, folder.name, true, null);
    for (const file of folder.files) {
      if (!claimedBy.has(file)) claimedBy.set(file, folder.id);
    }
  }

  const slugByTag = coursesByTag(input.groups);
  for (const group of input.groups) {
    for (const listed of group.rows) {
      const row =
        listed.kind === "course" && listed.slug === null ? { ...listed, slug: slugByTag(listed.tag) } : listed;
      const folderRow: FolderRow = {
        file: row.file,
        title: row.title,
        time: row.time,
        current: row.current,
        lesson: null,
        date: group.date.slice(5),
        topic: "",
        busy: busyFiles.includes(row.file),
        ...(row.kind === "book" ? { book: true } : {}),
        ...(pending[row.file] !== undefined ? { waiting: true } : {}),
      };
      // Today's 总控 session is the one on screen; earlier days' sessions stay
      // reachable under 「往日总控」 (collapsed, since no row is current/today).
      if (row.kind === "control") {
        if (group.date === todayDate || row.current) continue;
        draft("past-control", navStrings.pastControl, false, null).rows.push(folderRow);
        continue;
      }
      rowMeta.set(row.file, { date: group.date, kind: row.kind, slug: row.slug });
      const isCourseRow = row.kind === "course" && row.slug !== null;
      const parsedTitle = isCourseRow ? splitLessonTitle(row.title, row.tag) : null;
      const mappedLesson = isCourseRow
        ? lessonIdOfSession(input.courseLessonSessions, row.slug ?? "", row.file, group.date)
        : null;
      const lessonForFile = mappedLesson ?? parsedTitle?.id ?? null;
      const mappedContent =
        isCourseRow && row.slug !== null && lessonForFile !== null
          ? lessonContentOf(input.courseToday, row.slug, lessonForFile)
          : null;
      const topicForFile = shortTopic(mappedContent ?? parsedTitle?.content ?? "");
      if (isCourseRow && lessonForFile !== null) {
        sessionDetails.set(row.file, { lesson: lessonForFile, topic: topicForFile });
      }
      const customId = claimedBy.get(row.file);
      if (customId !== undefined) {
        draft(
          `custom:${customId}`,
          custom.find((item) => item.id === customId)?.name ?? "",
          true,
          null,
        ).rows.push(folderRow);
        continue;
      }
      if (row.kind === "course" && row.slug !== null) {
        const parsed: FolderRow =
          lessonForFile === null ? folderRow : { ...folderRow, lesson: lessonForFile, topic: topicForFile };
        draft(targetForCourse(row.slug, row.tag), "", false, null).rows.push(parsed);
        continue;
      }
      if (row.kind === "book" && row.slug !== null) {
        const subjectId = input.bookSubjects?.[row.slug] ?? null;
        const subject = subjectId === null ? undefined : domains?.domains.find((domain) => domain.id === subjectId);
        if (subject !== undefined) {
          draft(`subject:${subject.id}`, subject.title, false, subject.id).rows.push(folderRow);
          continue;
        }
      }
      // 领域问答以后进科目页「问这门课」；在这里统一进「其他」。
      draft("other", navStrings.other, false, null).rows.push(folderRow);
    }
  }

  const todayByKey = todayRowsByFolder({
    ...input,
    courses: input.courses,
    courseRows: input.courseRows,
    rowMeta,
    courseFiles: input.courseFiles,
    busyFiles,
    courseLessonSessions: input.courseLessonSessions,
    courseToday: input.courseToday,
    sessionDetails,
    todayDate,
    targetForCourse,
  });

  const folders: Folder[] = [...drafts.values()].map((found) => {
    const ownRows = todayByKey.get(found.key) ?? [];
    const today = ownRows[0]?.row ?? null;
    const todaySlugs = ownRows.map((item) => item.slug);
    const topFiles = new Map<string, string>();
    for (const item of ownRows) {
      if (item.topFile !== null) topFiles.set(item.slug, item.topFile);
    }
    const resolved = ownRows.map((item) => item.row);
    const keepToday = found.key.startsWith("subject:");
    const rows =
      today === null
        ? found.rows
        : found.rows
            .filter((row: FolderRow) => {
              const meta = rowMeta.get(row.file);
              if (meta === undefined) return true;
              const isToday = meta.date === todayDate;
              const sameCourse = meta.kind === "course" && todaySlugs.includes(meta.slug ?? "");
              if (!isToday || !sameCourse) return true;
              return keepToday || topFiles.get(meta.slug ?? "") !== row.file;
            })
            .map((row: FolderRow) => {
              const meta = rowMeta.get(row.file);
              if (meta === undefined) return row;
              const isToday = meta.date === todayDate;
              const sameCourse = meta.kind === "course" && todaySlugs.includes(meta.slug ?? "");
              return isToday && sameCourse ? { ...row, date: navStrings.todayRow } : row;
            });
    return {
      key: found.key,
      name: found.name,
      custom: found.custom,
      rows,
      today: resolved[0] ?? null,
      todayRows: resolved,
      dot: resolved.some((row) => row.when === "learning" ? row.scheduledToday === true : row.when === "today" && row.label !== "") ? "today" : "none",
      waiting: rows.some((row) => row.waiting === true),
    };
  });

  const visible = folders.filter(
    (folder) =>
      folder.custom ||
      folder.rows.length > 0 ||
      folder.today !== null ||
      (folder.key.startsWith("subject:") &&
        canvasSubjects.has(folder.key.slice("subject:".length))),
  );

  return visible.sort((a, b) => {
    if (a.key === "other") return 1;
    if (b.key === "other") return -1;
    if (a.key === "past-control") return 1;
    if (b.key === "past-control") return -1;
    if (a.custom !== b.custom) return a.custom ? 1 : -1;
    const aToday = a.today !== null ? 0 : 1;
    const bToday = b.today !== null ? 0 : 1;
    if (!a.custom && aToday !== bToday) return aToday - bToday;
    return compareText(a.name, b.name);
  });
}

/** Search titles inside each folder; today's lesson matches by label or full name. */
export function filterFolders(folders: Folder[], query: string): Folder[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return folders;
  const result: Folder[] = [];
  for (const folder of folders) {
    const rows = folder.rows.filter((row) => row.title.toLowerCase().includes(needle));
    const todayMatches =
      folder.today !== null &&
      (folder.today.label.toLowerCase().includes(needle) || folder.today.full.toLowerCase().includes(needle));
    if (rows.length === 0 && !todayMatches) continue;
    result.push({ ...folder, rows });
  }
  return result;
}
