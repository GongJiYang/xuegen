/**
 * The sidebar's 科目 folders: course / domain sessions filed under a subject,
 * user folders layered on top, and everything unidentified in 「其他」.
 *
 * Pure and clock-free: the caller passes the session groups, today's course
 * tabs, the course list and the subject sink from the 总控 panel.
 */

import type { SessionsView } from "../../skins/contract.js";
import type { SidebarCourse } from "./sidebar-view.js";
import { compareText } from "../../../shared/text-order.js";
import { navStrings } from "./strings.js";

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
}

export interface Folder {
  /** "subject:<id>" | "course:<slug>" | "custom:<id>" | "past-control" | "other" */
  key: string;
  name: string;
  custom: boolean;
  /** Newest first, as the session groups arrive. */
  rows: FolderRow[];
  /** Today's lesson for this subject, from the sidebar's course tabs. */
  today: {
    /** Only the lesson part, e.g. "D5"; shown after 「课 · 」. */
    label: string;
    /** The full course label, for the hover title. */
    full: string;
    busy: boolean;
    active: boolean;
    /** 今天已有这门课的课程会话。 */
    started: boolean;
    open: () => void;
  } | null;
  /** 「＋ 在 X 里问」; null for folders with no subject or no domain sink. */
  ask: (() => void) | null;
  dot: "today" | "none";
}

export interface CustomFolder {
  id: string;
  name: string;
  files: string[];
}

export interface BuildFoldersInput {
  groups: SessionsView["groups"];
  courses: SidebarCourse[];
  courseRows: { slug: string; label: string }[];
  domains: DomainSource | null;
  custom: CustomFolder[];
  /** `YYYY-MM-DD` of today, for placing today's 总控 row; defaults to the newest group's day. */
  today?: string;
}

/** The lesson part of a course label: after its last space, or the whole label. */
export function lessonOnly(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? label : label.slice(cut + 1);
}

/** The lesson part of a course label, or "" when the label names no lesson. */
export function lessonPart(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? "" : label.slice(cut + 1);
}

/** The part of a course label before its parenthetical edition hint. */
function shortName(label: string): string {
  const cut = [label.indexOf("（"), label.indexOf("(")].filter((index) => index >= 0);
  const first = cut.length === 0 ? label.length : Math.min(...cut);
  return label.slice(0, first).trim() || label.trim();
}

/** The subject that links this course slug, else whose title matches the course name (or is its prefix). */
function subjectFor(slug: string, name: string, domains: DomainSource | null): { id: string; title: string } | null {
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
  const drafts = new Map<string, FolderDraft>();
  const rowMeta = new Map<string, RowMeta>();
  const todayDate = input.today ?? input.groups[0]?.date;
  const courseLabels = new Map(input.courseRows.map((row) => [row.slug, row.label]));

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

  for (const group of input.groups) {
    for (const row of group.rows) {
      const folderRow: FolderRow = {
        file: row.file,
        title: row.title,
        time: row.time,
        current: row.current,
      };
      // Today's 总控 session is the one on screen; earlier days' sessions stay
      // reachable under 「往日总控」 (collapsed, since no row is current/today).
      if (row.kind === "control") {
        if (group.date === todayDate || row.current) continue;
        draft("past-control", navStrings.pastControl, false, null).rows.push(folderRow);
        continue;
      }
      rowMeta.set(row.file, { date: group.date, kind: row.kind, slug: row.slug });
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
        draft(targetForCourse(row.slug, row.tag), "", false, null).rows.push(folderRow);
        continue;
      }
      if (row.kind === "domain" && row.slug !== null) {
        const subject = domains?.domains.find((domain) => domain.id === row.slug);
        const key = `subject:${row.slug}`;
        const found = draft(key, subject?.title ?? row.tag, false, row.slug);
        if (subject !== undefined) found.name = subject.title;
        found.rows.push(folderRow);
        continue;
      }
      draft("other", navStrings.other, false, null).rows.push(folderRow);
    }
  }

  const todayByKey = new Map<string, Folder["today"]>();
  const todaySlugByKey = new Map<string, string>();
  for (const course of input.courses) {
    const prefix = course.key.startsWith("course:")
      ? "course:"
      : course.key.startsWith("open:")
        ? "open:"
        : null;
    if (prefix === null) continue;
    const slug = course.key.slice(prefix.length);
    const key = targetForCourse(slug, course.label);
    if (todayByKey.has(key)) continue;
    todayByKey.set(key, {
      label: lessonPart(course.label),
      full: course.label,
      busy: course.busy,
      active: course.active,
      // A `course:` tab only exists for a course opened today (session-tabs
      // filters on courseStartedOn), so it is proof the lesson was started even
      // when the session list has not picked up the new transcript yet.
      started: prefix === "course:",
      open: course.open,
    });
    todaySlugByKey.set(key, slug);
  }

  const folders: Folder[] = [...drafts.values()].map((found) => {
    const today = todayByKey.get(found.key) ?? null;
    const subjectId = found.subjectId;
    const todaySlug = todaySlugByKey.get(found.key);
    // The course tab already proves it: the session list only covers the open
    // session's workspace and misses a brand-new transcript until it is written,
    // so counting rows alone would flip 「接着上课」 back to 「开课」. Still count
    // today's rows too, for a course opened without a tab (outside a cycle).
    const started =
      today !== null &&
      (today.started ||
        found.rows.some((row) => {
          const meta = rowMeta.get(row.file);
          return meta !== undefined && meta.date === todayDate && meta.kind === "course" && meta.slug === todaySlug;
        }));
    const rows =
      today === null
        ? found.rows
        : found.rows.filter((row) => {
            const meta = rowMeta.get(row.file);
            if (meta === undefined) return true;
            const isToday = meta.date === todayDate;
            const sameCourse = meta.kind === "course" && meta.slug === todaySlug;
            return !(isToday && sameCourse);
          });
    return {
      key: found.key,
      name: found.name,
      custom: found.custom,
      rows,
      today: today === null ? null : { ...today, started },
      ask: subjectId !== null && domains !== null ? () => domains.open(subjectId) : null,
      dot: today !== null ? "today" : "none",
    };
  });

  // A folder appears only when it has a session or today's lesson, except user
  // folders, which stay even when empty.
  const visible = folders.filter((folder) => folder.custom || folder.rows.length > 0 || folder.today !== null);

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
