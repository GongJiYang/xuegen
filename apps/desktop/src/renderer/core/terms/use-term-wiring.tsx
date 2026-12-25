/**
 * App-level 术语 wiring: which subjects the open session marks, the lookup each
 * answer uses, the wide reader 「打开概念页」 opens, and the two hover-card actions.
 *
 * A course / book / 领域 session has one subject, so it gets one merged index. The
 * 总控 loads every subject's glossary but builds no global index: each answer
 * picks its own subjects (see `answer-subjects.ts`) and the 「术语」 tab follows.
 *
 * Kept out of `App.tsx` (already at its line cap) as one hook plus one scope
 * component; the provider wraps the transcript so both contexts (and the #196
 * question-card context) reach a skin.
 */

import { useMemo, type ReactNode } from "react";
import type { DomainSubject, ShelfListItem } from "@shared/data-protocol.js";
import type { AsyncState } from "../board/state.js";
import { useReader, type ReaderView } from "../board/use-reader.js";
import { TermActionsContext, type TermActions } from "./actions.js";
import type { AnswerScope } from "./answer-subjects.js";
import { TermIndexContext, TermScopeContext } from "./context.js";
import { sessionSubjectIds, subjectNames } from "./session-subjects.js";
import { termStrings } from "./strings.js";
import { buildTermIndex, type TermIndex } from "./term-index.js";
import { useSessionGlossaries } from "./use-session-terms.js";
import { AskContext, type AskScopeValue } from "../chat/ask-context.js";
import { CourseSlugContext } from "../lesson-article/course-context.js";
import { NextLessonContext, type NextLesson } from "../course-compact/next-lesson-context.js";

export interface TermWiring {
  /** The one index of a course / book / 领域 session; null in the 总控. */
  termIndex: TermIndex | null;
  /** The 总控's per-answer source; null in every other session. */
  termScope: AnswerScope | null;
  actions: TermActions;
  termReader: { view: ReaderView | null; onClose(): void };
  course?: string | null;
}

/** Provide the term lookup and actions to the transcript. */
export function TermScope({
  value,
  ask,
  nextLesson,
  children,
}: {
  value: TermWiring;
  ask?: AskScopeValue | undefined;
  nextLesson?: NextLesson | null | undefined;
  children: ReactNode;
}): ReactNode {
  return (
    <TermIndexContext.Provider value={value.termIndex}>
      <TermScopeContext.Provider value={value.termScope}>
        <TermActionsContext.Provider value={value.actions}>
          <CourseSlugContext.Provider value={value.course ?? null}>
            <NextLessonContext.Provider value={nextLesson}>
              <AskContext.Provider value={ask ?? null}>{children}</AskContext.Provider>
            </NextLessonContext.Provider>
          </CourseSlugContext.Provider>
        </TermActionsContext.Provider>
      </TermScopeContext.Provider>
    </TermIndexContext.Provider>
  );
}

/** Book slug → its subject id, from the loaded shelf rows. */
function shelfSubjects(state: AsyncState<ShelfListItem[]>): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  if (state.status !== "ready") return map;
  for (const row of state.value) map[row.slug] = row.subject ?? null;
  return map;
}

export function useTermWiring(
  domainSubject: string | null,
  subjects: DomainSubject[] | null,
  courseTitles: Readonly<Record<string, string>>,
  bookSlug: string | null,
  courseSlug: string | null,
  control: boolean,
  shelf: AsyncState<ShelfListItem[]>,
  openDomain: (subject: string, title: string, question?: string) => void,
): TermWiring {
  const bookSubjects = useMemo(() => shelfSubjects(shelf), [shelf]);
  const courseName = courseSlug === null ? null : (courseTitles[courseSlug] ?? courseSlug);
  const subjectIds = useMemo(
    () =>
      sessionSubjectIds({
        domain: domainSubject,
        book: bookSlug,
        course: courseSlug === null ? null : { slug: courseSlug, name: courseName ?? courseSlug },
        control,
        domains: subjects,
        bookSubjects,
        subjects,
      }),
    [domainSubject, subjects, bookSlug, courseSlug, courseName, control, bookSubjects],
  );
  const glossaries = useSessionGlossaries(subjectIds);
  const names = useMemo(
    () =>
      subjectNames({
        domains: subjects,
        courseTitles,
        books: shelf.status === "ready" ? shelf.value : null,
      }),
    [subjects, courseTitles, shelf],
  );
  const termIndex = useMemo(
    () => (control || glossaries === null ? null : buildTermIndex(glossaries)),
    [control, glossaries],
  );
  const termScope = useMemo<AnswerScope | null>(
    () => (control && glossaries !== null ? { glossaries, names } : null),
    [control, glossaries, names],
  );
  const reader = useReader();
  const actions = useMemo<TermActions>(
    () => ({
      openPage: (info) =>
        reader.openPage(info.path, info.page, termStrings.meta(info.subjectTitle, info.lesson, info.date)),
      ask: (info) => openDomain(info.subjectId, info.subjectTitle, `${info.term} 是什么？`),
    }),
    [reader, openDomain],
  );
  return { termIndex, termScope, actions, termReader: { view: reader.view, onClose: reader.close }, course: courseSlug };
}
