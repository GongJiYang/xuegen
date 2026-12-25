import type {
  SubjectStructure,
  SubjectStructureChapter,
  SubjectStructureConcept,
  SubjectStructureSection,
} from "@shared/subject-structure.js";
import { formatLearned } from "./detail.js";
import type { MapCard } from "./mind-map.js";
import { structureStrings } from "./strings.js";

export interface LessonPrereq {
  path: string;
  title: string;
  learned: string;
}

export interface LessonView {
  summary: string;
  sections: MapCard[];
  prereq: LessonPrereq[];
}

export interface LessonTarget {
  id: string;
  date: string;
  content?: string;
  done: boolean;
}

interface TodaySection {
  chapter: SubjectStructureChapter;
  section: SubjectStructureSection;
}

const MAX_PREREQ = 6;

function sectionsWhere(
  data: SubjectStructure,
  match: (section: SubjectStructureSection) => boolean,
): TodaySection[] {
  const out: TodaySection[] = [];
  for (const chapter of data.chapters) {
    for (const section of chapter.sections) {
      if (match(section)) out.push({ chapter, section });
    }
  }
  return out;
}

function todaySections(data: SubjectStructure): TodaySection[] {
  const lessonId = data.today === null ? null : data.today.lesson;
  if (lessonId !== null) {
    const byLesson = sectionsWhere(data, (section) => section.lessons.some((item) => item.id === lessonId));
    if (byLesson.length > 0) return byLesson;
  }
  const date = data.today === null ? null : data.today.date;
  if (date !== null) {
    const byDate = sectionsWhere(data, (section) => section.lessons.some((item) => item.date === date));
    if (byDate.length > 0) return byDate;
  }
  return sectionsWhere(data, (section) => section.state === "now");
}

export function structureLessonTarget(data: SubjectStructure, id: string): LessonTarget | null {
  const marks: { date: string; done: boolean }[] = [];
  for (const chapter of data.chapters) {
    for (const section of chapter.sections) {
      for (const item of section.lessons) {
        if (item.id === id) marks.push({ date: item.date, done: item.done });
      }
    }
  }
  const first = marks[0];
  if (first === undefined) return null;
  return { id, date: first.date, done: marks.every((mark) => mark.done) };
}

function matches(a: string, b: string): boolean {
  return a !== "" && b !== "" && (a.includes(b) || b.includes(a));
}

function needlesOf(data: SubjectStructure, sections: TodaySection[]): string[] {
  const plan = data.today === null ? [] : data.today.plan;
  const needles = [
    ...plan,
    ...sections.flatMap(({ section }) => section.plan),
    ...sections.flatMap(({ section }) => (section.titleZh === null ? [] : [section.titleZh])),
  ];
  return [...new Set(needles)].filter((needle) => needle !== "");
}

function matchedTitle(concept: SubjectStructureConcept, needles: string[]): string | null {
  for (const term of concept.terms) {
    if (needles.some((needle) => matches(term.term, needle))) return `${concept.title} · ${term.term}`;
  }
  return needles.some((needle) => matches(concept.title, needle)) ? concept.title : null;
}

function focusChapterPaths(data: SubjectStructure, sections: TodaySection[]): Set<string> {
  const labels = new Set(sections.map(({ chapter }) => chapter.label));
  const paths = new Set<string>();
  for (const chapter of data.chapters) {
    if (!labels.has(chapter.label)) continue;
    for (const section of chapter.sections) {
      for (const path of section.concepts) paths.add(path);
    }
  }
  return paths;
}

export function lessonPrereqs(data: SubjectStructure): LessonPrereq[] {
  if (data.today === null) return [];
  const sections = todaySections(data);
  const needles = needlesOf(data, sections);
  const focusPaths = focusChapterPaths(data, sections);
  const picked = new Map<string, { title: string; learned: string; date: string }>();
  for (const [path, concept] of Object.entries(data.concepts)) {
    const learned = formatLearned(concept.learned);
    if (learned === null || concept.learned === null) continue;
    if (concept.learned.date >= data.today.date) continue;
    const title = matchedTitle(concept, needles) ?? (focusPaths.has(path) ? concept.title : null);
    if (title === null) continue;
    picked.set(path, { title, learned, date: concept.learned.date });
  }
  return [...picked.entries()]
    .sort(([, left], [, right]) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0))
    .slice(0, MAX_PREREQ)
    .map(([path, item]) => ({ path, title: item.title, learned: item.learned }));
}

function sectionLabel(section: SubjectStructureSection): string {
  return `${section.label} ${section.titleZh ?? section.title}`;
}

function plannedCard(plan: string[], done: boolean): MapCard {
  return {
    key: "today-plan",
    label: structureStrings.planned,
    sub: null,
    state: done ? "done" : "now",
    chips: plan,
    selected: false,
    dim: false,
  };
}

function sectionCard(chapter: SubjectStructureChapter, section: SubjectStructureSection): MapCard {
  return {
    key: `sec-${chapter.label}-${section.label}`,
    label: sectionLabel(section),
    sub: null,
    state: section.state,
    chips: section.plan,
    selected: false,
    dim: false,
  };
}

function rangeLabel(sections: TodaySection[]): string {
  const first = sections[0];
  const last = sections[sections.length - 1];
  if (first === undefined || last === undefined) return "";
  if (sections.length === 1) return first.section.label;
  return `${first.section.label}–${last.section.label.replace(/^§/, "")}`;
}

function summaryLabels(data: SubjectStructure, sections: TodaySection[]): string {
  const chapter =
    sections[0]?.chapter ?? data.chapters.find((item) => item.state === "now") ?? null;
  if (chapter === null) return "";
  const range = rangeLabel(sections);
  return range === "" ? chapter.label : `${chapter.label} ${range}`;
}

export function alignToday(
  data: SubjectStructure,
  target: LessonTarget | null | undefined,
  _today: string,
): SubjectStructure {
  if (target === undefined || target === null) return data;
  if (data.today !== null && data.today.lesson === target.id) {
    return {
      ...data,
      today: {
        ...data.today,
        date: target.date,
        content: target.content ?? data.today.content,
        done: target.done,
      },
    };
  }
  return {
    ...data,
    today: {
      lesson: target.id,
      date: target.date,
      content: target.content ?? "",
      plan: [],
      done: target.done,
    },
  };
}

export function lessonView(data: SubjectStructure): LessonView | null {
  if (data.today === null) return null;
  const sections = todaySections(data);
  const prereq = lessonPrereqs(data);
  const allPlanned = sections.every(({ section }) => section.plan.length === 0);
  let cards: MapCard[] = [];
  if (sections.length > 0) {
    cards =
      allPlanned && data.today.plan.length > 0
        ? [plannedCard(data.today.plan, data.today.done)]
        : sections.map(({ chapter, section }) => sectionCard(chapter, section));
  }
  const labels = summaryLabels(data, sections);
  return {
    summary: data.today.done
      ? structureStrings.lessonDoneSummary(labels, sections.length, prereq.length)
      : structureStrings.lessonSummary(labels, sections.length, prereq.length),
    sections: cards,
    prereq,
  };
}
