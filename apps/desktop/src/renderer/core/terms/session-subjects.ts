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
  former?: readonly string[];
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

/** A book row the 总控 may use as a subject name; only the fields it needs. */
export interface SubjectBookRow {
  subject?: string | null;
  title: string;
  short: string;
}

export interface SubjectNamesInput {
  domains: readonly SessionSubjectRow[] | null;
  /** Course slug → its title, for the course names a subject's answers may use. */
  courseTitles: Readonly<Record<string, string>>;
  books: readonly SubjectBookRow[] | null;
}

/**
 * Subject id → the names an answer may use for it: the subject title, each
 * course's title (its slug when unnamed), and each book's title and short name.
 *
 * All from data, so a new subject or a new course works without a code change.
 */
export function subjectNames(input: SubjectNamesInput): Record<string, string[]> {
  const names = new Map<string, Set<string>>();
  const add = (subject: string, name: string): void => {
    const trimmed = name.trim();
    if (trimmed === "") return;
    const found = names.get(subject) ?? new Set<string>();
    found.add(trimmed);
    names.set(subject, found);
  };
  const current = new Set<string>();
  for (const domain of input.domains ?? []) {
    current.add(domain.title.trim());
    for (const course of domain.courses ?? []) current.add((input.courseTitles[course] ?? course).trim());
  }
  for (const book of input.books ?? []) {
    current.add(book.title.trim());
    current.add(book.short.trim());
  }
  const formerOwners = new Map<string, Set<string>>();
  for (const domain of input.domains ?? []) {
    for (const former of domain.former ?? []) {
      const name = former.trim();
      if (name === "") continue;
      const owners = formerOwners.get(name) ?? new Set<string>();
      owners.add(domain.id);
      formerOwners.set(name, owners);
    }
  }
  for (const domain of input.domains ?? []) {
    add(domain.id, domain.title);
    for (const course of domain.courses ?? []) add(domain.id, input.courseTitles[course] ?? course);
  }
  for (const book of input.books ?? []) {
    if (book.subject === undefined || book.subject === null) continue;
    add(book.subject, book.title);
    add(book.subject, book.short);
  }
  for (const domain of input.domains ?? []) {
    for (const former of domain.former ?? []) {
      const name = former.trim();
      if (name === "" || current.has(name)) continue;
      if (formerOwners.get(name)?.size !== 1) continue;
      add(domain.id, name);
    }
  }
  return Object.fromEntries([...names].map(([subject, set]) => [subject, [...set]]));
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
