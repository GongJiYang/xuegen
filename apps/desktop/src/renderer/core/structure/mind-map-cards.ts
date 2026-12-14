import type {
  SubjectStructure,
  SubjectStructureChapter,
  SubjectStructureConcept,
  SubjectStructureSection,
} from "@shared/subject-structure.js";
import { lessonPrereqs } from "./lesson.js";
import type { MapCard, MindMapOptions, NodeState } from "./mind-map.js";
import { structureStrings } from "./strings.js";

const MAX_CHAPTER_LABEL = 16;
const MAX_TERMS = 6;

export function titleOf(item: { title: string; titleZh: string | null }): string {
  return item.titleZh ?? item.title;
}

export function chapterLabel(chapter: SubjectStructureChapter): string {
  const label = `${chapter.label} ${titleOf(chapter)}`;
  return label.length > MAX_CHAPTER_LABEL ? `${label.slice(0, MAX_CHAPTER_LABEL - 1)}…` : label;
}

export function sectionLabel(section: SubjectStructureSection): string {
  return `${section.label} ${titleOf(section)}`;
}

export function chapterKey(chapter: SubjectStructureChapter): string {
  return `ch-${chapter.label}`;
}

export function sectionKey(chapter: SubjectStructureChapter, section: SubjectStructureSection): string {
  return `sec-${chapter.label}-${section.label}`;
}

export function conceptKey(path: string): string {
  return `c-${path}`;
}

export function chapterConcepts(chapter: SubjectStructureChapter): string[] {
  const paths = new Set<string>();
  for (const section of chapter.sections) {
    for (const path of section.concepts) paths.add(path);
  }
  return [...paths];
}

export function doneLessons(chapters: SubjectStructureChapter[]): number {
  const ids = new Set<string>();
  for (const chapter of chapters) {
    for (const section of chapter.sections) {
      for (const lesson of section.lessons) {
        if (lesson.done) ids.add(lesson.id);
      }
    }
  }
  return ids.size;
}

function termChips(concept: SubjectStructureConcept): string[] {
  const terms = concept.terms.map((term) => term.term);
  if (terms.length <= MAX_TERMS) return terms;
  return [...terms.slice(0, MAX_TERMS - 1), `+${terms.length - MAX_TERMS + 1}`];
}

export function conceptState(data: SubjectStructure, path: string): NodeState {
  const concept = data.concepts[path];
  if (concept === undefined) return "todo";
  if (concept.learned !== null) return "done";
  const states: NodeState[] = [];
  for (const chapter of data.chapters) {
    for (const section of chapter.sections) {
      if (section.concepts.includes(path)) states.push(section.state);
    }
  }
  if (states.includes("now")) return "now";
  return states.includes("done") ? "done" : "todo";
}

function chapterSub(data: SubjectStructure, chapter: SubjectStructureChapter): string {
  if (chapter.state === "now") {
    return data.today === null
      ? structureStrings.chapterTodo
      : structureStrings.chapterToday(data.today.lesson);
  }
  if (chapter.state === "done") {
    return structureStrings.chapterLine(chapter.sections.length, chapterConcepts(chapter).length);
  }
  return structureStrings.chapterTodo;
}

function chapterCard(
  data: SubjectStructure,
  chapter: SubjectStructureChapter,
  dim: boolean,
  selected: boolean,
): MapCard {
  return {
    key: chapterKey(chapter),
    label: chapterLabel(chapter),
    sub: chapterSub(data, chapter),
    state: chapter.state,
    chips: [],
    selected,
    dim,
  };
}

export function restCard(from: SubjectStructureChapter, to: SubjectStructureChapter): MapCard {
  return {
    key: "rest",
    label: structureStrings.rest(from.label, to.label),
    sub: null,
    state: "todo",
    chips: [],
    selected: false,
    dim: true,
  };
}

export function courseBookName(course: SubjectStructure["course"]): string | null {
  if (course === null) return null;
  const match = /[（(]([^（）()]+)[）)]/.exec(course.title);
  const name = match?.[1]?.trim() ?? "";
  return name === "" ? course.title : name;
}

export function rootCard(data: SubjectStructure): MapCard {
  const lessons = structureStrings.lessonsDone(doneLessons(data.chapters));
  const book = courseBookName(data.course);
  return {
    key: "root",
    label: data.subject.title,
    sub: book === null ? lessons : `${book} · ${lessons}`,
    state: "now",
    chips: [],
    selected: false,
    dim: false,
  };
}

function plannedCard(plan: string[]): MapCard {
  return {
    key: "today-plan",
    label: structureStrings.planned,
    sub: null,
    state: "now",
    chips: plan,
    selected: false,
    dim: false,
  };
}

function sectionCard(
  chapter: SubjectStructureChapter,
  section: SubjectStructureSection,
  selected: boolean,
): MapCard {
  return {
    key: sectionKey(chapter, section),
    label: sectionLabel(section),
    sub: null,
    state: section.state,
    chips: section.state === "now" ? section.plan : [],
    selected,
    dim: false,
  };
}

function chapterSelected(chapter: SubjectStructureChapter, selected: string | null): boolean {
  if (selected === null) return false;
  if (chapterKey(chapter) === selected) return true;
  return chapter.sections.some((section) => section.concepts.includes(selected));
}

function sectionSelected(
  chapter: SubjectStructureChapter,
  section: SubjectStructureSection,
  selected: string | null,
): boolean {
  if (selected === null) return false;
  if (sectionKey(chapter, section) === selected) return true;
  return section.concepts.includes(selected);
}

export function chapterCardFor(
  data: SubjectStructure,
  chapter: SubjectStructureChapter,
  focus: SubjectStructureChapter | null,
  selected: string | null,
): MapCard {
  return chapterCard(data, chapter, focus?.label !== chapter.label, chapterSelected(chapter, selected));
}

export function sectionCards(
  data: SubjectStructure,
  chapter: SubjectStructureChapter,
  sections: SubjectStructureSection[],
  selected: string | null,
): MapCard[] {
  const now = sections.filter((section) => section.state === "now");
  const planned = now.length > 0 && now.every((section) => section.plan.length === 0);
  const cards: MapCard[] = [];
  let inserted = false;
  for (const section of sections) {
    if (planned && !inserted && section.state === "now") {
      cards.push(plannedCard(data.today === null ? [] : data.today.plan));
      inserted = true;
    }
    cards.push(sectionCard(chapter, section, sectionSelected(chapter, section, selected)));
  }
  return cards;
}

function defaultSection(sections: SubjectStructureSection[]): SubjectStructureSection | null {
  const now = sections.find((section) => section.state === "now");
  if (now !== undefined) return now;
  return sections.find((section) => section.concepts.length > 0) ?? null;
}

export function resolveSection(
  sections: SubjectStructureSection[],
  wanted: string | null | undefined,
): SubjectStructureSection | null {
  if (wanted === null) return null;
  if (wanted !== undefined) {
    const found = sections.find((section) => section.label === wanted);
    if (found !== undefined) return found;
  }
  return defaultSection(sections);
}

function conceptCard(data: SubjectStructure, path: string, selected: string | null): MapCard | null {
  const concept = data.concepts[path];
  if (concept === undefined) return null;
  return {
    key: conceptKey(path),
    label: concept.title,
    sub: null,
    state: conceptState(data, path),
    chips: termChips(concept),
    selected: path === selected,
    dim: false,
    path,
  };
}

function prereqCards(data: SubjectStructure, selected: string | null): MapCard[] {
  const cards: MapCard[] = [];
  for (const item of lessonPrereqs(data)) {
    const concept = data.concepts[item.path];
    if (concept === undefined) continue;
    cards.push({
      key: conceptKey(item.path),
      label: item.title,
      sub: null,
      state: "done",
      chips: termChips(concept),
      selected: item.path === selected,
      dim: false,
      path: item.path,
    });
  }
  return cards;
}

export function conceptCards(
  data: SubjectStructure,
  chapter: SubjectStructureChapter,
  section: SubjectStructureSection | null,
  filter: MindMapOptions["filter"],
  selected: string | null,
): MapCard[] {
  if (filter === "today") return prereqCards(data, selected);
  const paths = section === null ? chapterConcepts(chapter) : section.concepts;
  const cards: MapCard[] = [];
  for (const path of paths) {
    if (filter === "done" && conceptState(data, path) !== "done") continue;
    const card = conceptCard(data, path, selected);
    if (card !== null) cards.push(card);
  }
  return cards;
}
