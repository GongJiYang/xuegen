/**
 * The contexts that carry term data into a skin.
 *
 * `TermIndexContext` holds the session's term lookup (App provides it once the
 * glossaries load). `TermScopeContext` holds the 总控's per-answer source: every
 * subject's glossary plus the names an answer may use for each. `TermPlanContext`
 * holds the per-answer decision of which content block may mark which terms and
 * with which lookup; `MessageRenderer` provides it around one answer. A skin
 * reads them only through the hooks below, so it never sees the raw maps.
 */

import { createContext, useContext } from "react";
import type { ContentNode } from "../content/nodes.js";
import { glossaryIndex, type AnswerScope } from "./answer-subjects.js";
import type { TermIndex, TermInfo } from "./term-index.js";

export const TermIndexContext = createContext<TermIndex | null>(null);

export const TermScopeContext = createContext<AnswerScope | null>(null);

/** One block's allowed keys plus the lookup that resolved them. */
export interface TermMark {
  keys: ReadonlySet<string>;
  index: TermIndex;
}

export const TermPlanContext = createContext<Map<ContentNode, TermMark> | null>(null);

/** The terms a content block may mark, or null outside an answer or without a lookup. */
export function useTermMarks(node: ContentNode): ReadonlySet<string> | null {
  const plan = useContext(TermPlanContext);
  return plan?.get(node)?.keys ?? null;
}

/** The lookup the block's keys came from; null when the block is not marked. */
export function useTermIndex(node: ContentNode): TermIndex | null {
  const plan = useContext(TermPlanContext);
  return plan?.get(node)?.index ?? null;
}

/**
 * Look up one marked term's entry when drawing the hover box.
 *
 * A 总控 answer resolves through its subject (the mark carries the subject id);
 * every other session has one merged index.
 */
export function useTermInfo(): (key: string, subjectId: string | null) => TermInfo | null {
  const index = useContext(TermIndexContext);
  const scope = useContext(TermScopeContext);
  return (key: string, subjectId: string | null) => {
    if (index !== null) return index.byKey.get(key) ?? null;
    if (scope === null || subjectId === null) return null;
    const glossary = scope.glossaries.find((item) => item.subject === subjectId);
    return glossary === undefined ? null : glossaryIndex(glossary).byKey.get(key) ?? null;
  };
}
