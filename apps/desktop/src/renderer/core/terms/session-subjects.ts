/**
 * Which subjects' glossaries a session should mark terms from.
 *
 * A course / book / 领域 session only knows its own subject; the 总控 sees them
 * all. Pure and clock-free: the caller passes the open session, the subject
 * list, and the book → subject map the sidebar already builds.
 */

import { subjectFor } from "../nav/folders.js";

/** The subject rows the sidebar files courses under (guest of `DomainSource`). */
export interface SessionSubjectRow {
  id: string;
  title: string;
  courses?: string[];
}

export interface SessionSubjectsInput {
  /** The open 领域 session's subject id, else null. */
  domain: string | null;
  /** The open book session's slug, else null. */
  book: string | null;
  /** The open course session's slug and course name, else null. */
  course: { slug: string; name: string } | null;
  /** True in the 总控 session. */
  control: boolean;
  /** Every subject row (`domain.subjects`), for the course link and the 总控's full list. */
  domains: readonly SessionSubjectRow[] | null;
  /** Book slug → its subject id, else null (see `bookSubjects` in `folders.ts`). */
  bookSubjects: Readonly<Record<string, string | null>>;
  /** Every subject with its concept-page count, for filtering the 总控's list. */
  subjects: readonly { id: string; pages: number }[] | null;
}

/** The subject ids the session's answers may mark terms from. */
export function sessionSubjectIds(input: SessionSubjectsInput): string[] {
  if (input.domain !== null) return [input.domain];
  if (input.book !== null) {
    const subject = input.bookSubjects[input.book];
    return subject === undefined || subject === null ? [] : [subject];
  }
  if (input.course !== null) {
    const subject = subjectFor(input.course.slug, input.course.name, input.domains === null ? null : { domains: input.domains });
    return subject === null ? [] : [subject.id];
  }
  if (input.control) {
    return (input.subjects ?? []).filter((subject) => subject.pages > 0).map((subject) => subject.id);
  }
  return [];
}
