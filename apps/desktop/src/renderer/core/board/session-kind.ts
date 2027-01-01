import type { ChatMessage, CourseLessonSessions, SessionRole } from "@shared/protocol.js";
import type { DomainSubject } from "@shared/data-protocol.js";
import { strings } from "../strings.js";
import { askStrings } from "../domain/ask-strings.js";
import { bookStrings } from "../shelf-book/strings.js";
import type { SessionGroup } from "./session-list.js";
import type { CourseTodayMap } from "./course-today.js";
import { lessonContentOf, lessonDoneOf, shortTopic } from "./course-today.js";
import { currentSessionLessonId } from "./session-lesson.js";
import { courseRowLesson } from "./lesson-session-file.js";
import { subjectFor } from "../nav/folders.js";
import { courseChatName, shortName } from "../nav/folders-subjects.js";

/** What the open transcript is, in the order the composer and title prefer it. */
export type SessionKindName = "book" | "domain" | "course" | "other";

export interface SessionKindInput {
  /** `bookSession.current`. */
  book: { short: string } | null;
  /** `domainSession.current`. */
  domain: { title: string } | null;
  /** The active course's title when its session is open, else null. */
  courseTitle: string | null;
}

export interface SessionKind {
  title: string | null;
  placeholder: string | undefined;
  kind: SessionKindName;
}

/**
 * The session title and composer placeholder: a book beats a 领域 session, which
 * beats a course. The 总控 title (planbook suffix) is chosen by the caller.
 */
export function sessionKind(input: SessionKindInput): SessionKind {
  if (input.book !== null) {
    return {
      title: input.book.short,
      placeholder: bookStrings.placeholder(input.book.short),
      kind: "book",
    };
  }
  if (input.domain !== null) {
    return {
      title: strings.domain.tabTitle(input.domain.title),
      placeholder: askStrings.placeholder(input.domain.title),
      kind: "domain",
    };
  }
  if (input.courseTitle !== null) {
    return { title: input.courseTitle, placeholder: undefined, kind: "course" };
  }
  return { title: null, placeholder: undefined, kind: "other" };
}

export function readingCourse(
  activeCourse: string | null,
  role: SessionRole | null | undefined,
): string | null {
  if (activeCourse !== null) return activeCourse;
  if (role?.kind === "course" && role.slug !== "") return role.slug;
  return null;
}

export interface SessionHeaderInput {
  messages: readonly ChatMessage[];
  preface: string | null;
  sessionFile: string | null;
  role: SessionRole | null;
  activeCourse: string | null;
  groups: readonly SessionGroup[];
  tabs: { items: readonly { active: boolean; label: string }[] } | null;
  courseTitles: Record<string, string>;
  subjects: readonly DomainSubject[] | null;
  courseToday: CourseTodayMap | null;
  courseLessonSessions: Record<string, CourseLessonSessions> | undefined;
}

export interface SessionHeader {
  course: string | null;
  lesson: string | null;
  lessonDone: boolean;
  oldCourseTitle: string | null;
}

export function sessionHeaderOf(input: SessionHeaderInput): SessionHeader {
  const course = readingCourse(input.activeCourse, input.role);
  const group = input.groups.find((item) => item.rows.some((row) => row.file === input.sessionFile));
  const row = group?.rows.find((item) => item.file === input.sessionFile) ?? null;
  const rowTitle = row?.title ?? input.tabs?.items.find((item) => item.active)?.label ?? null;
  const courseTitle = course === null ? null : (input.courseTitles[course] ?? course);
  const lesson = course === null ? null : currentSessionLessonId(input.messages, input.preface, rowTitle, courseTitle);
  const lessonDone = course !== null && lesson !== null && lessonDoneOf(input.courseToday, course, lesson) === true;
  const domains = input.subjects === null ? null : { domains: input.subjects };
  const subject = course === null ? null : subjectFor(course, shortName(courseTitle ?? course), domains);
  const names = [row?.tag, courseTitle, shortName(courseTitle ?? course ?? ""), subject?.title, ...(subject?.former ?? [])].filter((name): name is string => typeof name === "string" && name.trim() !== "");
  const rowLesson =
    row !== null && course !== null
      ? courseRowLesson({ ...row, slug: row.slug ?? course }, group?.date ?? "", input.courseLessonSessions, names)
      : null;
  const effectiveLesson = rowLesson?.id ?? lesson;
  let oldCourseTitle: string | null = null;
  if (course !== null && subject !== null) {
    if (effectiveLesson !== null) {
      const content =
        rowLesson?.id === effectiveLesson
          ? (lessonContentOf(input.courseToday, course, effectiveLesson) ?? rowLesson.parsed?.content ?? "")
          : (lessonContentOf(input.courseToday, course, effectiveLesson) ?? "");
      oldCourseTitle = courseChatName(subject.title, effectiveLesson, shortTopic(content));
    } else {
      oldCourseTitle = subject.title;
    }
  } else if (row !== null && course !== null && input.activeCourse === null) {
    oldCourseTitle = row.title;
  }
  return { course, lesson, lessonDone, oldCourseTitle };
}
