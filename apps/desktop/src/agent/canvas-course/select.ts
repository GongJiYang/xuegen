import { relative, resolve, sep } from "node:path";
import type { SubjectStructure, SubjectStructureChapter } from "../../shared/subject-structure.js";
import { clipSummary } from "../../shared/canvas-concept.js";
import { compareText } from "../../shared/text-order.js";

export interface CourseInfo {
  slug: string;
  title: string;
  book: string | null;
}

export interface CourseCard {
  path: string;
  title: string;
  summary: string;
  course: string;
  chapter: string | null;
  section: string | null;
  pages: string | null;
  lesson: string | null;
  lessonDate: string | null;
  sectionLabels: string[];
  material?: string;
  sections?: string[];
}

export interface CourseGroup {
  key: string;
  heading: string;
  chapter: string | null;
  cards: CourseCard[];
}

export interface SelectInput {
  structure: SubjectStructure;
  vault: string;
  pageTexts?: ReadonlyMap<string, string>;
  storedPaths?: ReadonlySet<string>;
  fallbackCourse?: CourseInfo | null;
}

export interface SelectedCourse {
  course: CourseInfo | null;
  cards: CourseCard[];
}

export function vaultRelativePath(vault: string, file: string): string {
  const rel = relative(resolve(vault), resolve(file)).split(sep).join("/");
  if (rel !== "" && !rel.startsWith("../") && rel !== "..") return rel;
  const posix = file.split(sep).join("/");
  const conceptMarker = "wiki/knowledge/concepts/";
  const conceptAt = posix.indexOf(conceptMarker);
  if (conceptAt !== -1) return posix.slice(conceptAt);
  const wikiMarker = "/wiki/";
  const wikiAt = posix.indexOf(wikiMarker);
  if (wikiAt !== -1) return posix.slice(wikiAt + 1);
  return rel;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function definitionFromText(text: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+Definition\b/i.test(line.trim()));
  if (start === -1) return "";
  for (const line of lines.slice(start + 1)) {
    if (/^##\s+/.test(line.trim())) break;
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const cut = trimmed.indexOf("。");
    const sentence = (cut === -1 ? trimmed : trimmed.slice(0, cut)).replace(/[*`$]/g, "").trim();
    return sentence;
  }
  return "";
}

function summaryOf(definition: string | null, text: string): string {
  if (definition !== null && definition.trim() !== "") return clipSummary(definition);
  return clipSummary(definitionFromText(text));
}

export function extractSectionNumber(text: string): string | null {
  const match = text.match(/(?:^|[\s§])(\d+(?:\.\d+)+)(?=$|[\s:：.、])/);
  if (match?.[1] !== undefined) return match[1];
  const lead = text.trim().match(/^§?\s*(\d+(?:\.\d+)+)/);
  return lead?.[1] ?? null;
}

function normalizeChapter(chapter: SubjectStructureChapter, vault: string): SubjectStructureChapter {
  return {
    ...chapter,
    sections: chapter.sections.map((section) => ({
      ...section,
      concepts: section.concepts.map((item) => vaultRelativePath(vault, item)),
    })),
  };
}

function hasStored(
  stored: ReadonlySet<string> | undefined,
  rel: string,
  raw: string,
  vault: string,
): boolean {
  if (stored === undefined) return false;
  if (stored.has(rel) || stored.has(raw)) return true;
  for (const item of stored) {
    if (vaultRelativePath(vault, item) === rel) return true;
  }
  return false;
}

function pagesFirstNumber(pages: string | null): number {
  if (pages === null) return Number.POSITIVE_INFINITY;
  const match = pages.match(/\d+/);
  return match === null ? Number.POSITIVE_INFINITY : Number(match[0]);
}

export function selectCourseCards(input: SelectInput): SelectedCourse {
  const course: CourseInfo | null =
    input.structure.course !== null
      ? {
          slug: input.structure.course.slug,
          title: input.structure.course.title,
          book: input.structure.course.book === "" ? null : input.structure.course.book,
        }
      : (input.fallbackCourse ?? null);
  if (course === null) return { course: null, cards: [] };
  const chapters = input.structure.chapters.map((chapter) => normalizeChapter(chapter, input.vault));
  const linkRe = new RegExp(`\\[\\[courses/${escapeRegExp(course.slug)}(?:[\\]|#]|$)`);
  const cards: CourseCard[] = [];
  for (const [rawPath, concept] of Object.entries(input.structure.concepts)) {
    const path = vaultRelativePath(input.vault, rawPath);
    const text = input.pageTexts?.get(rawPath) ?? input.pageTexts?.get(path) ?? "";
    const pages = concept.pages === null || concept.pages === "" ? null : concept.pages;
    const hasBookPages = course.book !== null && pages !== null;
    const stored = hasStored(input.storedPaths, path, rawPath, input.vault);
    const learned = stored || (input.storedPaths === undefined && concept.learned !== null);
    const linked = linkRe.test(text);
    if (!hasBookPages && !learned && !linked) continue;
    const matches: { chapter: SubjectStructureChapter; sectionLabel: string }[] = [];
    for (const chapter of chapters) {
      for (const section of chapter.sections) {
        if (section.concepts.includes(path)) {
          matches.push({ chapter, sectionLabel: section.label });
        }
      }
    }
    const matchedChapters = new Set(matches.map((item) => item.chapter.label));
    const isOverview = pages === null || matchedChapters.size !== 1;
    const chapter = isOverview ? null : (matches[0]?.chapter ?? null);
    const section = isOverview ? null : (matches[0]?.sectionLabel ?? null);
    cards.push({
      path,
      title: concept.title,
      summary: summaryOf(concept.definition, text),
      course: course.slug,
      chapter: chapter?.label ?? null,
      section,
      pages,
      lesson: concept.learned?.lesson ?? null,
      lessonDate: concept.learned?.date ?? null,
      sectionLabels: matches.map((item) => item.sectionLabel),
    });
  }
  return { course, cards };
}

export function groupCourseCards(
  cards: readonly CourseCard[],
  structure: SubjectStructure,
  vault: string,
): CourseGroup[] {
  const chapters = structure.chapters.map((chapter) => normalizeChapter(chapter, vault));
  const chapterOrder = new Map(chapters.map((chapter, index) => [chapter.label, index]));
  const sectionOrder = new Map<string, number>();
  let counter = 0;
  for (const chapter of chapters) {
    for (const section of chapter.sections) {
      sectionOrder.set(`${chapter.label}\u0000${section.label}`, counter);
      counter += 1;
    }
  }
  const overview = cards.filter((card) => card.chapter === null).sort((a, b) => compareText(a.path, b.path));
  const groups: CourseGroup[] = [];
  if (overview.length > 0) {
    groups.push({ key: "overview", heading: "总览", chapter: null, cards: overview });
  }
  const byChapter = new Map<string, CourseCard[]>();
  for (const card of cards) {
    if (card.chapter === null) continue;
    const list = byChapter.get(card.chapter) ?? [];
    list.push(card);
    byChapter.set(card.chapter, list);
  }
  const labels = [...byChapter.keys()].sort(
    (a, b) => (chapterOrder.get(a) ?? 9999) - (chapterOrder.get(b) ?? 9999) || compareText(a, b),
  );
  for (const label of labels) {
    const chapter = chapters.find((item) => item.label === label);
    const title = chapter === undefined ? "" : (chapter.titleZh !== null && chapter.titleZh.trim() !== "" ? chapter.titleZh : chapter.title);
    const heading = title === "" ? label : `${label} · ${title}`;
    const list = byChapter.get(label) ?? [];
    list.sort((a, b) => {
      const sa = sectionOrder.get(`${label}\u0000${a.section ?? ""}`) ?? 9999;
      const sb = sectionOrder.get(`${label}\u0000${b.section ?? ""}`) ?? 9999;
      if (sa !== sb) return sa - sb;
      const pa = pagesFirstNumber(a.pages);
      const pb = pagesFirstNumber(b.pages);
      if (pa !== pb) return pa - pb;
      return compareText(a.path, b.path);
    });
    groups.push({ key: label, heading, chapter: label, cards: list });
  }
  return groups;
}
