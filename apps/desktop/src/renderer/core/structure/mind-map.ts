import type { SubjectStructure, SubjectStructureChapter, SubjectStructureSection } from "@shared/subject-structure.js";
import {
  chapterCardFor,
  chapterKey,
  conceptCards,
  conceptKey,
  restCard,
  resolveSection,
  rootCard,
  sectionCards,
  sectionKey,
} from "./mind-map-cards.js";

export type NodeState = "done" | "now" | "todo";

export interface MapCard {
  key: string;
  label: string;
  sub: string | null;
  state: NodeState;
  chips: string[];
  selected: boolean;
  dim: boolean;
  path?: string;
}

export interface MindMapView {
  root: MapCard;
  columns: MapCard[][];
  focusChapter: string | null;
  edges: { from: string; to: string }[];
  deps: { from: string; to: string }[];
}

export interface MindMapOptions {
  focusChapter?: string | null;
  focusSection?: string | null;
  selected?: string | null;
  filter: "all" | "done" | "today";
  showDeps: boolean;
}

type ChapterEntry =
  | { kind: "chapter"; chapter: SubjectStructureChapter }
  | { kind: "rest"; from: SubjectStructureChapter; to: SubjectStructureChapter };

function keep(state: NodeState, filter: MindMapOptions["filter"]): boolean {
  if (filter === "all") return true;
  return state === (filter === "done" ? "done" : "now");
}

function chapterEntries(chapters: SubjectStructureChapter[]): ChapterEntry[] {
  let lastActive = -1;
  chapters.forEach((chapter, index) => {
    if (chapter.state !== "todo") lastActive = index;
  });
  const entries: ChapterEntry[] = chapters
    .slice(0, lastActive + 1)
    .map((chapter) => ({ kind: "chapter", chapter }));
  const tail = chapters.slice(lastActive + 1);
  const first = tail[0];
  const last = tail[tail.length - 1];
  if (first !== undefined && last !== undefined) entries.push({ kind: "rest", from: first, to: last });
  return entries;
}

function defaultFocus(chapters: SubjectStructureChapter[]): SubjectStructureChapter | null {
  const now = chapters.find((chapter) => chapter.state === "now");
  if (now !== undefined) return now;
  return [...chapters].reverse().find((chapter) => chapter.state === "done") ?? null;
}

function resolveFocus(
  chapters: SubjectStructureChapter[],
  wanted: string | null | undefined,
): SubjectStructureChapter | null {
  if (wanted !== null && wanted !== undefined) {
    const found = chapters.find((chapter) => chapter.label === wanted);
    if (found !== undefined) return found;
  }
  return defaultFocus(chapters);
}

function buildEdges(
  chapterCards: MapCard[],
  focus: SubjectStructureChapter | null,
  sections: SubjectStructureSection[],
  cards: MapCard[],
  focusSection: SubjectStructureSection | null,
  concepts: MapCard[],
): { from: string; to: string }[] {
  const edges = chapterCards.map((card) => ({ from: "root", to: card.key }));
  if (focus === null) return edges;
  const keys = new Set(cards.map((card) => card.key));
  for (const section of sections) {
    const key = sectionKey(focus, section);
    if (keys.has(key)) edges.push({ from: chapterKey(focus), to: key });
  }
  if (focusSection !== null) {
    const from = sectionKey(focus, focusSection);
    if (keys.has(from)) {
      for (const card of concepts) edges.push({ from, to: card.key });
    }
  }
  return edges;
}

function buildDeps(data: SubjectStructure, cards: MapCard[]): { from: string; to: string }[] {
  const keys = new Set(cards.map((card) => card.key));
  const deps: { from: string; to: string }[] = [];
  for (const card of cards) {
    if (card.path === undefined) continue;
    const concept = data.concepts[card.path];
    if (concept === undefined) continue;
    for (const dep of concept.deps) {
      const key = conceptKey(dep);
      if (keys.has(key)) deps.push({ from: card.key, to: key });
    }
  }
  return deps;
}

export function mindMapView(data: SubjectStructure, opts: MindMapOptions): MindMapView {
  const entries = chapterEntries(data.chapters).filter((entry) =>
    entry.kind === "rest" ? opts.filter === "all" : keep(entry.chapter.state, opts.filter),
  );
  const chapters = entries.flatMap((entry) => (entry.kind === "chapter" ? [entry.chapter] : []));
  const focus = resolveFocus(chapters, opts.focusChapter);
  const selected = opts.selected ?? null;
  const chapterColumn = entries.map((entry) =>
    entry.kind === "rest"
      ? restCard(entry.from, entry.to)
      : chapterCardFor(data, entry.chapter, focus, selected),
  );
  const sections =
    focus === null ? [] : focus.sections.filter((section) => keep(section.state, opts.filter));
  const focusSection = resolveSection(sections, opts.focusSection);
  const sectionColumn = focus === null ? [] : sectionCards(data, focus, sections, selected);
  const conceptColumn =
    focus === null ? [] : conceptCards(data, focus, focusSection, opts.filter, selected);
  const columns = [chapterColumn, sectionColumn, conceptColumn];
  return {
    root: rootCard(data),
    columns,
    focusChapter: focus?.label ?? null,
    edges: buildEdges(chapterColumn, focus, sections, sectionColumn, focusSection, conceptColumn),
    deps: opts.showDeps ? buildDeps(data, conceptColumn) : [],
  };
}
