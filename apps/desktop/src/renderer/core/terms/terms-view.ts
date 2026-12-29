/**
 * The 「术语」 tab's view model: the day's fresh words from 今日要点 plus the
 * library terms the answer already used, ordered by first appearance. Pure, so
 * the skin only lays it out.
 */

import type { ChatMessage } from "@shared/protocol.js";
import type { PinBoard, PinDefinition } from "../chat/pin-board.js";
import { planTerms, searchableText } from "./mark-terms.js";
import { scopedTermIndex, type AnswerScope } from "./answer-subjects.js";
import { termStrings } from "./strings.js";
import type { TermIndex, TermInfo } from "./term-index.js";

export interface FreshTerm {
  term: string;
  en: string | null;
  definition: string;
}

export interface TermsTabView {
  /** `termStrings.tab` of the fresh + used count. */
  label: string;
  fresh: FreshTerm[];
  /** Library terms used in this session's answers, in first-appearance order. */
  used: TermInfo[];
  /** The empty copy when both lists are empty, else null. */
  empty: string | null;
}

/** Split 「闭包（closure）」 into its Chinese term and its English name. */
export function splitEnglish(term: string): { term: string; en: string | null } {
  const match = /^(.*?)[（(]([^（）()]*)[）)]\s*$/.exec(term);
  if (!match) return { term: term.trim(), en: null };
  const en = (match[2] ?? "").trim();
  return { term: (match[1] ?? "").trim(), en: en === "" ? null : en };
}

/** One 今日要点 line as a fresh-term row. */
function freshEntry(item: PinDefinition): FreshTerm {
  const { term, en } = splitEnglish(item.term);
  return { term, en, definition: item.body };
}

/**
 * The used terms across assistant answers, in first-appearance order.
 *
 * Each answer resolves its own lookup, so the 总控 lists only the words the
 * answer actually marked, from the subject that answer talks about.
 */
function usedTerms(
  messages: readonly ChatMessage[],
  index: TermIndex | null,
  scope: AnswerScope | null,
  freshNames: ReadonlySet<string>,
): TermInfo[] {
  if (index === null && scope === null) return [];
  const answers = messages.filter((message) => message.role === "assistant");
  const used: TermInfo[] = [];
  const seen = new Set<string>();
  for (const answer of answers) {
    const answerIndex = scopedTermIndex(index, scope, answer.markdown);
    if (answerIndex === null) continue;
    const allowed = planTerms([answer.markdown], answerIndex)[0];
    if (allowed === undefined) continue;
    const source = searchableText(answer.markdown);
    const ordered = [...allowed].sort((a, b) => source.indexOf(a) - source.indexOf(b) || b.length - a.length);
    for (const key of ordered) {
      if (seen.has(key)) continue;
      seen.add(key);
      if (freshNames.has(key)) continue;
      const info = answerIndex.byKey.get(key);
      if (info !== undefined) used.push(info);
    }
  }
  return used;
}

/** Build the 「术语」 tab view for the current session. */
export function termsTabView(
  messages: readonly ChatMessage[],
  index: TermIndex | null,
  pin: PinBoard | null,
  scope: AnswerScope | null = null,
): TermsTabView {
  const fresh = (pin?.defs?.items ?? []).filter((item) => item.term.trim() !== "").map(freshEntry);
  const freshNames = new Set(fresh.map((entry) => entry.term));
  const used = usedTerms(messages, index, scope, freshNames);
  return {
    label: termStrings.tab(fresh.length + used.length),
    fresh,
    used,
    empty: fresh.length === 0 && used.length === 0 ? termStrings.empty : null,
  };
}
