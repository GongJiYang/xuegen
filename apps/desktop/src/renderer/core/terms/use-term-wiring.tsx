/**
 * App-level 术语 wiring: which subjects the open session marks, the merged
 * index, the wide reader 「打开概念页」 opens, and the two hover-card actions.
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
import { TermIndexContext } from "./context.js";
import { sessionSubjectIds } from "./session-subjects.js";
import { termStrings } from "./strings.js";
import type { TermIndex } from "./term-index.js";
import { useSessionTerms } from "./use-session-terms.js";
import { AskContext, type AskScopeValue } from "../chat/ask-context.js";

export interface TermWiring {
  termIndex: TermIndex | null;
  actions: TermActions;
  termReader: { view: ReaderView | null; onClose(): void };
}

/** Provide the term index and actions to the transcript. */
export function TermScope({
  value,
  ask,
  children,
}: {
  value: TermWiring;
  ask?: AskScopeValue | undefined;
  children: ReactNode;
}): ReactNode {
  return (
    <TermIndexContext.Provider value={value.termIndex}>
      <TermActionsContext.Provider value={value.actions}>
        <AskContext.Provider value={ask ?? null}>{children}</AskContext.Provider>
      </TermActionsContext.Provider>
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
  bookSlug: string | null,
  courseSlug: string | null,
  courseName: string | null,
  control: boolean,
  shelf: AsyncState<ShelfListItem[]>,
  openDomain: (subject: string, title: string, question?: string) => void,
): TermWiring {
  const bookSubjects = useMemo(() => shelfSubjects(shelf), [shelf]);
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
  const termIndex = useSessionTerms(subjectIds);
  const reader = useReader();
  const actions = useMemo<TermActions>(
    () => ({
      openPage: (info) =>
        reader.openPage(info.path, info.page, termStrings.meta(info.subjectTitle, info.lesson, info.date)),
      ask: (info) => openDomain(info.subjectId, info.subjectTitle, `${info.term} 是什么？`),
    }),
    [reader, openDomain],
  );
  return { termIndex, actions, termReader: { view: reader.view, onClose: reader.close } };
}
