/**
 * The term lookup index behind hover marks and the 「术语」 tab: every entry of
 * the session's glossaries, keyed by the Chinese text that appears in answers.
 *
 * Pure: the hook that loads the glossaries lives in `use-session-terms.ts`; this
 * module only merges them so the plan and the tab read one shape.
 */

import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import { compareText } from "@shared/text-order.js";

export interface TermInfo {
  /** The text to match in an answer (the entry's `term`). */
  key: string;
  term: string;
  en: string | null;
  /** The entry's own definition, else its page's, else null. */
  definition: string | null;
  /** The concept page's title. */
  page: string;
  /** The concept page's path (what the reading layer opens). */
  path: string;
  subjectId: string;
  subjectTitle: string;
  /** The group's label, e.g. 「离散数学 D5」; null for the ungrouped tail. */
  lesson: string | null;
  /** The group's date; null for the ungrouped tail. */
  date: string | null;
}

export interface TermIndex {
  byKey: Map<string, TermInfo>;
  /** Keys longest first, equal lengths in dictionary order. */
  keys: string[];
}

/** True for a term shorter than two characters; such keys never get marked. */
function tooShort(key: string): boolean {
  return Array.from(key).length < 2;
}

/** One entry's definition, falling back to its page's definition. */
function definitionOf(entry: DomainTerm, pageDefinitions: Map<string, string>): string | null {
  if (entry.definition !== null) return entry.definition;
  return pageDefinitions.get(entry.path) ?? null;
}

/** Add one entry to the index, keeping the first occurrence. */
function collect(
  index: Map<string, TermInfo>,
  entry: DomainTerm,
  subject: DomainGlossary,
  lesson: string | null,
  date: string | null,
  pageDefinitions: Map<string, string>,
): void {
  if (tooShort(entry.term)) return;
  const info: TermInfo = {
    key: entry.term,
    term: entry.term,
    en: entry.en,
    definition: definitionOf(entry, pageDefinitions),
    page: entry.page,
    path: entry.path,
    subjectId: subject.subject,
    subjectTitle: subject.title,
    lesson,
    date,
  };
  const existing = index.get(entry.term);
  if (existing === undefined) {
    index.set(entry.term, info);
    return;
  }
  if (existing.definition === null && info.definition !== null) {
    existing.definition = info.definition;
  }
}

/** Merge every subject's glossary into one lookup. */
export function buildTermIndex(glossaries: readonly DomainGlossary[]): TermIndex {
  const byKey = new Map<string, TermInfo>();
  for (const subject of glossaries) {
    const pageDefinitions = new Map<string, string>();
    const entries = [...subject.groups.flatMap((group) => group.terms), ...subject.other];
    for (const entry of entries) {
      if (entry.kind === "page" && entry.definition !== null) {
        pageDefinitions.set(entry.path, entry.definition);
      }
    }
    for (const group of subject.groups) {
      for (const entry of group.terms) {
        collect(byKey, entry, subject, group.label, group.date, pageDefinitions);
      }
    }
    for (const entry of subject.other) {
      collect(byKey, entry, subject, null, null, pageDefinitions);
    }
  }
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length || compareText(a, b));
  return { byKey, keys };
}
