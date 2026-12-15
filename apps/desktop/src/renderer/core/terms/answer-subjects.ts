/**
 * Which subjects an answer is about: the 总控's evidence-based choice.
 *
 * A course / book / 领域 session already knows its one subject. The 总控 sees
 * every subject's glossary, so it decides per answer: a subject counts as being
 * talked about when the answer names it (subject / course / book name, at least
 * two characters) or uses at least two of its exclusive terms. Only those
 * subjects' glossaries may mark the answer.
 *
 * Pure: `searchableText` blanks code, math, and wikilinks first, so a subject
 * name inside `code` or `$math$` is never evidence.
 */

import type { DomainGlossary } from "@shared/data-protocol.js";
import { searchableText } from "./mark-terms.js";
import { buildTermIndex, type TermIndex } from "./term-index.js";

export interface AnswerScope {
  /** Every subject's glossary the session loaded (the 总控 loads all of them). */
  glossaries: readonly DomainGlossary[];
  /** Subject id → its names: subject title, course names, book short names. */
  names: Readonly<Record<string, readonly string[]>>;
}

interface Evidence {
  glossary: DomainGlossary;
  /** Exclusive terms found in the answer (only this subject has them). */
  hits: number;
  named: boolean;
}

/** Terms shorter than two characters never mark and never count as evidence. */
function marksAsTerm(key: string): boolean {
  return Array.from(key).length >= 2;
}

/** One glossary's own keys, each counted once even when it repeats. */
function keysOf(glossary: DomainGlossary): string[] {
  const keys = new Set<string>();
  for (const group of glossary.groups) for (const entry of group.terms) keys.add(entry.term);
  for (const entry of glossary.other) keys.add(entry.term);
  return [...keys].filter(marksAsTerm);
}

/** Every name the answer may use for this subject. */
function namesOf(scope: AnswerScope, glossary: DomainGlossary): string[] {
  return [glossary.title, ...(scope.names[glossary.subject] ?? [])].filter(marksAsTerm);
}

/** The evidence for one answer: which subject it talks about, and how strongly. */
function evidenceOf(scope: AnswerScope, text: string): Evidence[] {
  const visible = searchableText(text);
  const keys = scope.glossaries.map(keysOf);
  const owners = new Map<string, number>();
  for (const list of keys) {
    for (const key of list) owners.set(key, (owners.get(key) ?? 0) + 1);
  }
  return scope.glossaries.map((glossary, position) => {
    const own = keys[position] ?? [];
    const hits = own.filter((key) => owners.get(key) === 1 && visible.includes(key)).length;
    const named = namesOf(scope, glossary).some((name) => visible.includes(name));
    return { glossary, hits, named };
  });
}

/** True when the answer is about this subject: named, or two exclusive terms. */
function inPlay(evidence: Evidence): boolean {
  return evidence.named || evidence.hits >= 2;
}

/**
 * The subjects the answer talks about, in glossary order.
 *
 * One exclusive term alone is not enough: everyday words like 「实现」 live in
 * some subject's glossary without the answer being about that subject.
 */
export function answerSubjects(scope: AnswerScope, text: string): string[] {
  return evidenceOf(scope, text)
    .filter(inPlay)
    .map((evidence) => evidence.glossary.subject);
}

/**
 * The glossaries an answer may mark from.
 *
 * A key two talking subjects share is settled by exclusive-term hits: the
 * stronger subject's definition wins, an equal tie marks nothing. A subject the
 * answer is not about drops out entirely, so its words never mark here.
 */
export function answerGlossaries(scope: AnswerScope, text: string): DomainGlossary[] {
  const talking = evidenceOf(scope, text).filter(inPlay);
  if (talking.length === 0) return [];
  const keyLists = new Map(talking.map((evidence) => [evidence.glossary.subject, new Set(keysOf(evidence.glossary))]));
  const winners = new Map<string, string | null>();
  for (const evidence of talking) {
    for (const key of keyLists.get(evidence.glossary.subject) ?? []) {
      const claimants = talking.filter((other) => keyLists.get(other.glossary.subject)?.has(key) === true);
      if (claimants.length < 2 || winners.has(key)) continue;
      const best = Math.max(...claimants.map((claimant) => claimant.hits));
      const top = claimants.filter((claimant) => claimant.hits === best);
      winners.set(key, top.length === 1 ? (top[0]?.glossary.subject ?? null) : null);
    }
  }
  return talking.map(({ glossary }) => {
    const keep = (entry: { term: string }): boolean => {
      if (!marksAsTerm(entry.term)) return true;
      const winner = winners.get(entry.term);
      return winner === undefined || winner === glossary.subject;
    };
    return {
      ...glossary,
      groups: glossary.groups.map((group) => ({ ...group, terms: group.terms.filter(keep) })),
      other: glossary.other.filter(keep),
    };
  });
}

/** One glossary indexed on its own; cached, so the hover card can resolve by subject. */
const singleIndexes = new WeakMap<DomainGlossary, TermIndex>();

/** The index of one glossary (used to read a marked term's definition by subject). */
export function glossaryIndex(glossary: DomainGlossary): TermIndex {
  const cached = singleIndexes.get(glossary);
  if (cached !== undefined) return cached;
  const index = buildTermIndex([glossary]);
  singleIndexes.set(glossary, index);
  return index;
}

/**
 * The lookup one answer uses: the session's own index when it has one, else the
 * index of the subjects this answer talks about (null when it talks about none).
 */
export function scopedTermIndex(
  session: TermIndex | null,
  scope: AnswerScope | null,
  text: string,
): TermIndex | null {
  if (session !== null) return session;
  if (scope === null) return null;
  const chosen = answerGlossaries(scope, text);
  return chosen.length === 0 ? null : buildTermIndex(chosen);
}
