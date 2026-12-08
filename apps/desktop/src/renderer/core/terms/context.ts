/**
 * The two contexts that carry term data into a skin.
 *
 * `TermIndexContext` holds the session's term lookup (App provides it once the
 * terms load). `TermPlanContext` holds the per-answer decision of which content
 * block may mark which terms; `MessageRenderer` provides it around one answer.
 * A skin reads them only through the hooks below, so it never sees the raw maps.
 */

import { createContext, useContext } from "react";
import type { ContentNode } from "../content/nodes.js";
import type { TermIndex, TermInfo } from "./term-index.js";

export const TermIndexContext = createContext<TermIndex | null>(null);

export const TermPlanContext = createContext<Map<ContentNode, Set<string>> | null>(null);

/** The terms a content block may mark, or null outside an answer or without a lookup. */
export function useTermMarks(node: ContentNode): ReadonlySet<string> | null {
  const plan = useContext(TermPlanContext);
  return plan?.get(node) ?? null;
}

/** Look up one marked term's entry when drawing the hover box. */
export function useTermInfo(): (key: string) => TermInfo | null {
  const index = useContext(TermIndexContext);
  return (key: string) => index?.byKey.get(key) ?? null;
}
