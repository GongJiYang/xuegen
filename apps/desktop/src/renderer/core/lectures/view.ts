/**
 * 科目页「讲义」左列的视图模型（#414 4/4，纯函数）。
 *
 * 把 `lectures.list` 里每门课的原文按「日期 + 课次」归组，再把讲义按
 * `sources` 里的原文文件名挂到对应组；挂不上的进「其他讲义」。不碰 React、
 * client 或时间，方便单测。
 */

import type { CourseLectures, LectureRaw, SubjectLectures } from "@shared/lectures.js";
import { compareText } from "@shared/text-order.js";
import { lectureStrings } from "./strings.js";

export interface LectureRawRef {
  path: string;
  label: string;
}

export interface LectureNoteRef {
  path: string;
  title: string;
  /** 原文文件名列表（切「原文」时读第一份）。 */
  sources: readonly string[];
}

export interface LectureRow {
  /** Unique across courses: `<slug>|<date>|<lessons>`. */
  key: string;
  /** 「D5」 / 「D5–D6」 / 没课次时「未记课次」 / 「其他讲义」. */
  lessons: string;
  topic: string | null;
  date: string;
  raws: LectureRawRef[];
  notes: LectureNoteRef[];
}

export type LectureState = "done" | "raw";

/** A raw's lesson label: one id, a ranged multi-id, or a note that none was recorded. */
export function lessonLabel(raw: LectureRaw): string {
  if (raw.lessons.length === 0) return lectureStrings.noLesson;
  const first = raw.lessons[0]!;
  const last = raw.lessons[raw.lessons.length - 1]!;
  return first === last ? first : `${first}–${last}`;
}

/** The course slug in a lecture path (`wiki/courses/<slug>/lectures/...`). */
export function lectureCourseSlug(path: string): string | null {
  const parts = path.split("/");
  if (parts.length < 3 || parts[0] !== "wiki" || parts[1] !== "courses") return null;
  return parts[2] ?? null;
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function dateDesc(a: { date: string }, b: { date: string }): number {
  return compareText(b.date, a.date);
}

function groupKey(raw: LectureRaw): string {
  return `${raw.date}|${raw.lessons.join(",")}`;
}

function groupRaw(raw: LectureRaw, key: string): LectureRow {
  return {
    key,
    lessons: lessonLabel(raw),
    topic: raw.topic,
    date: raw.date,
    raws: [{ path: raw.path, label: `${raw.date} 上课原文` }],
    notes: [],
  };
}

/** Attach a note to the group holding its first matching source; otherwise mark it orphaned. */
function attachNote(note: LectureNoteRef, rows: readonly LectureRow[], orphans: LectureNoteRef[]): void {
  for (const source of note.sources) {
    const group = rows.find((row) => row.raws.some((raw) => fileName(raw.path) === source));
    if (group !== undefined) {
      group.notes.push(note);
      return;
    }
  }
  orphans.push(note);
}

function courseRows(course: CourseLectures): LectureRow[] {
  const groups = new Map<string, LectureRow>();
  for (const raw of course.raw) {
    const key = `${course.slug}|${groupKey(raw)}`;
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, groupRaw(raw, key));
      continue;
    }
    existing.raws.push({ path: raw.path, label: `${raw.date} 上课原文` });
    if (existing.topic === null && raw.topic !== null) existing.topic = raw.topic;
  }
  const rows = [...groups.values()];
  const orphans: LectureNoteRef[] = [];
  for (const note of course.notes) {
    attachNote({ path: note.path, title: note.title, sources: note.sources }, rows, orphans);
  }
  if (orphans.length > 0) {
    rows.push({
      key: `${course.slug}|other`,
      lessons: "其他讲义",
      topic: null,
      date: "",
      raws: [],
      notes: orphans,
    });
  }
  return rows;
}

/** Every course's lessons, newest first. */
export function lectureRows(data: SubjectLectures): LectureRow[] {
  return data.courses.flatMap(courseRows).sort(dateDesc);
}

/** A lesson row has a lecture once any note is attached to it. */
export function lectureState(row: LectureRow): LectureState {
  return row.notes.length > 0 ? "done" : "raw";
}
