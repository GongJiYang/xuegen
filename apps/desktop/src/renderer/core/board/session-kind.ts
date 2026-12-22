import type { SessionRole } from "@shared/protocol.js";
import { strings } from "../strings.js";
import { askStrings } from "../domain/ask-strings.js";
import { bookStrings } from "../shelf-book/strings.js";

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
