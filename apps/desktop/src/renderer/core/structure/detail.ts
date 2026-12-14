import type { SubjectStructure, SubjectStructureConcept } from "@shared/subject-structure.js";
import { structureStrings } from "./strings.js";

const WIKILINK_RE = /\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;

export interface ConceptDetail {
  title: string;
  path: string;
  definition: string;
  terms: string[];
  pages: string;
  learned: string | null;
  deps: string[];
  usedBy: string[];
  cards: string;
  pending: string[];
}

export function formatLearned(learned: SubjectStructureConcept["learned"]): string | null {
  if (learned === null) return null;
  if (learned.lesson === null) return learned.date.slice(5);
  return structureStrings.learned(learned.lesson, learned.date);
}

function termLabel(term: SubjectStructureConcept["terms"][number]): string {
  return term.en === null || term.en === "" ? term.term : `${term.term}（${term.en}）`;
}

function plainTarget(target: string): string {
  const segments = target.trim().split("/");
  const last = (segments[segments.length - 1] ?? target).replace(/^#+/, "");
  return last.endsWith(".md") ? last.slice(0, -".md".length) : last;
}

export function plainWikiText(value: string): string {
  return value.replace(WIKILINK_RE, (_match: string, target: string, label?: string) => {
    const shown = (label ?? "").trim();
    return shown === "" ? plainTarget(target) : shown;
  });
}

function hierarchy(data: SubjectStructure, path: string): string[] {
  for (const chapter of data.chapters) {
    for (const section of chapter.sections) {
      if (!section.concepts.includes(path)) continue;
      return [
        data.subject.title,
        `${chapter.label} ${chapter.titleZh ?? chapter.title}`,
        `${section.label} ${section.titleZh ?? section.title}`,
      ];
    }
  }
  return [data.subject.title];
}

function titles(data: SubjectStructure, paths: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const path of paths) {
    const concept = data.concepts[path];
    if (concept === undefined || seen.has(concept.title)) continue;
    seen.add(concept.title);
    out.push(concept.title);
  }
  return out;
}

function usedBy(data: SubjectStructure, path: string): string[] {
  const paths = Object.entries(data.concepts)
    .filter(([key, concept]) => key !== path && concept.deps.includes(path))
    .map(([key]) => key);
  return titles(data, paths);
}

export function conceptDetail(data: SubjectStructure, path: string): ConceptDetail | null {
  const concept = data.concepts[path];
  if (concept === undefined) return null;
  return {
    title: concept.title,
    path: structureStrings.path(hierarchy(data, path)),
    definition: plainWikiText(concept.definition ?? ""),
    terms: concept.terms.map(termLabel),
    pages: concept.pages ?? "",
    learned: formatLearned(concept.learned),
    deps: titles(data, concept.deps),
    usedBy: usedBy(data, path),
    cards: structureStrings.detailCards(concept.cards),
    pending: concept.pending.map(plainWikiText),
  };
}
