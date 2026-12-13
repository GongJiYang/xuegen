import type {
  ConceptChip,
  CourseOutline,
  OutlineChapter,
  OutlineSection,
  SubjectOutlineView,
} from "../subject/outline-view.js";
import { pyramidStrings } from "./strings.js";

export type PyramidState = "root" | "done" | "now" | "todo";

export interface PyramidNode {
  key: string;
  label: string;
  level: 0 | 1 | 2 | 3;
  state: PyramidState;
  children: PyramidNode[];
  path?: string;
  expandable?: boolean;
}

export interface PyramidOptions {
  focus?: string | "auto";
  expandDone?: readonly string[];
}

export interface PyramidTree {
  root: PyramidNode;
  lessonsDone: number;
  concepts: number;
  todaySections: number;
  summary: string;
}

const MAX_LABEL = 18;
const MAX_CONCEPTS = 4;
const SHOWN_CONCEPTS = 3;

function truncate(label: string): string {
  return label.length > MAX_LABEL ? `${label.slice(0, MAX_LABEL - 1)}…` : label;
}

function chapterLabel(chapter: OutlineChapter): string {
  return truncate(`${chapter.label} ${chapter.title}`);
}

function sectionLabel(section: OutlineSection): string {
  return truncate(`${section.label} ${section.title}`);
}

function hasToday(section: OutlineSection, today: string): boolean {
  return section.lessons.some((lesson) => lesson.date === today && lesson.state !== "done");
}

function chapterState(chapter: OutlineChapter, today: string): PyramidState {
  if (chapter.sections.some((section) => hasToday(section, today))) return "now";
  return chapter.state === "done" || chapter.state === "partial" ? "done" : "todo";
}

function sectionState(section: OutlineSection, today: string): PyramidState {
  if (hasToday(section, today)) return "now";
  return section.lessons.length > 0 && section.lessons.every((lesson) => lesson.state === "done")
    ? "done"
    : "todo";
}

function shownConcepts(section: OutlineSection): ConceptChip[] {
  return section.concepts.length > MAX_CONCEPTS
    ? section.concepts.slice(0, SHOWN_CONCEPTS)
    : section.concepts;
}

function conceptNodes(
  section: OutlineSection,
  sectionKey: string,
  state: PyramidState,
): PyramidNode[] {
  const shown = shownConcepts(section);
  const nodes: PyramidNode[] = shown.map((concept) => ({
    key: `c-${concept.path}`,
    label: concept.title,
    level: 3,
    state: state === "now" ? "done" : state,
    children: [],
    path: concept.path,
  }));
  const hidden = section.concepts.length - shown.length;
  if (hidden > 0) {
    nodes.push({
      key: `${sectionKey}-more`,
      label: pyramidStrings.more(hidden),
      level: 3,
      state,
      children: [],
    });
  }
  return nodes;
}

function sectionNode(section: OutlineSection, today: string): PyramidNode {
  const label = sectionLabel(section);
  const key = `sec-${label}`;
  const state = sectionState(section, today);
  return { key, label, level: 2, state, children: conceptNodes(section, key, state) };
}

function chapterNode(chapter: OutlineChapter, today: string): PyramidNode {
  const label = chapterLabel(chapter);
  const state = chapterState(chapter, today);
  const sections =
    state === "todo"
      ? []
      : chapter.sections
          .filter((section) => section.lessons.length > 0)
          .map((section) => sectionNode(section, today));
  return { key: `ch-${label}`, label, level: 1, state, children: sections };
}

function chapterNodes(chapters: OutlineChapter[], today: string): PyramidNode[] {
  const nodes = chapters.map((chapter) => chapterNode(chapter, today));
  let lastActive = -1;
  nodes.forEach((node, index) => {
    if (node.state !== "todo") lastActive = index;
  });
  const tail = chapters.slice(lastActive + 1);
  if (tail.length === 0) return nodes;
  const first = tail[0]!;
  const last = tail[tail.length - 1]!;
  return [
    ...nodes.slice(0, lastActive + 1),
    {
      key: "rest",
      label: pyramidStrings.rest(first.label, last.label),
      level: 1,
      state: "todo",
      children: [],
    },
  ];
}

function countConcepts(node: PyramidNode): number {
  const self = node.path === undefined ? 0 : 1;
  return self + node.children.reduce((sum, child) => sum + countConcepts(child), 0);
}

function countToday(node: PyramidNode): number {
  const self = node.level === 2 && node.state === "now" ? 1 : 0;
  return self + node.children.reduce((sum, child) => sum + countToday(child), 0);
}

function autoFocus(nodes: PyramidNode[]): string | null {
  const now = nodes.find((node) => node.state === "now");
  if (now !== undefined) return now.key;
  const done = [...nodes].reverse().find((node) => node.state === "done");
  return done === undefined ? null : done.key;
}

function foldDoneSections(node: PyramidNode, expanded: readonly string[]): PyramidNode {
  const doneKey = `${node.key}-done`;
  if (expanded.includes(doneKey)) return node;
  const now = node.children.filter((child) => child.state === "now");
  const done = node.children.filter((child) => child.state === "done");
  if (now.length === 0 || done.length === 0) return node;
  return {
    ...node,
    children: [
      {
        key: doneKey,
        label: pyramidStrings.doneSections(done.length),
        level: 2,
        state: "done",
        children: [],
        expandable: true,
      },
      ...now,
    ],
  };
}

function collapseOthers(
  nodes: PyramidNode[],
  focus: string | "auto",
  expandDone: readonly string[],
): PyramidNode[] {
  const target = focus === "auto" ? autoFocus(nodes) : focus;
  return nodes.map((node) => {
    if (node.key === target) return foldDoneSections(node, expandDone);
    if (node.state === "todo" || node.children.length === 0) return node;
    const count = countConcepts(node);
    return {
      ...node,
      label: count > 0 ? `${node.label}${pyramidStrings.count(count)}` : node.label,
      children: [],
      expandable: true,
    };
  });
}

function doneLessons(chapters: OutlineChapter[]): number {
  const ids = new Set<string>();
  for (const chapter of chapters) {
    for (const section of chapter.sections) {
      for (const lesson of section.lessons) {
        if (lesson.state === "done") ids.add(lesson.id);
      }
    }
  }
  return ids.size;
}

function firstBookCourse(view: SubjectOutlineView): CourseOutline | null {
  return view.courses.find((course) => course.book !== null) ?? null;
}

export function pyramidTree(
  view: SubjectOutlineView,
  subjectTitle: string,
  today: string,
  options: PyramidOptions = {},
): PyramidTree | null {
  const course = firstBookCourse(view);
  if (course === null) return null;
  const chapters = chapterNodes(course.chapters, today);
  const full: PyramidNode = {
    key: "root",
    label: subjectTitle,
    level: 0,
    state: "root",
    children: chapters,
  };
  const lessonsDone = doneLessons(course.chapters);
  const concepts = countConcepts(full);
  const todaySections = countToday(full);
  const root =
    options.focus === undefined
      ? full
      : {
          ...full,
          children: collapseOthers(full.children, options.focus, options.expandDone ?? []),
        };
  return {
    root,
    lessonsDone,
    concepts,
    todaySections,
    summary: pyramidStrings.summary(subjectTitle, lessonsDone, concepts, todaySections),
  };
}
