import type { PageRange } from "../../shared/book-pages.js";
import { toPdfRange } from "../../shared/book-pages.js";
import { parsePagesLabel } from "../../shared/canvas-concept.js";
import type { MaterialSection } from "../../shared/material.js";
import { isBodySection } from "../../shared/section-body.js";
import type { CourseCard } from "./select.js";
import { extractSectionNumber, labelNumber } from "./section-number.js";

function pageCount(range: PageRange): number {
  return range.to - range.from + 1;
}

function rangesMatch(left: PageRange, right: PageRange): boolean {
  const from = Math.max(left.from, right.from);
  const to = Math.min(left.to, right.to);
  const overlap = Math.max(0, to - from + 1);
  const shorter = Math.min(pageCount(left), pageCount(right));
  return overlap > 0 && shorter > 0 && overlap / shorter >= 0.5;
}

function matchIds(
  card: CourseCard,
  sections: readonly MaterialSection[],
  pageOffset: number | undefined,
): string[] {
  const body = sections.filter((section) => isBodySection(section.title));
  const found = new Set<string>();
  const numbers = new Set(card.sectionLabels.map(labelNumber));
  for (const section of body) {
    const number = extractSectionNumber(section.title);
    if (number !== null && numbers.has(number)) found.add(section.id);
  }
  if (found.size === 0 && pageOffset !== undefined) {
    const ranges = parsePagesLabel(card.pages).map((range) => toPdfRange(range, pageOffset));
    if (ranges.length > 0) {
      for (const section of body) {
        if (section.from === undefined || section.to === undefined) continue;
        const bounds = { from: section.from, to: section.to };
        if (ranges.some((range) => rangesMatch(range, bounds))) found.add(section.id);
      }
    }
  }
  return body.filter((section) => found.has(section.id)).map((section) => section.id);
}

export function attachMaterialSections(
  cards: readonly CourseCard[],
  materialId: string | null,
  sections: readonly MaterialSection[],
  pageOffset: number | undefined,
): CourseCard[] {
  return cards.map((card) => {
    const base: CourseCard = {
      path: card.path,
      title: card.title,
      summary: card.summary,
      course: card.course,
      chapter: card.chapter,
      section: card.section,
      pages: card.pages,
      lesson: card.lesson,
      lessonDate: card.lessonDate,
      sectionLabels: card.sectionLabels,
    };
    if (materialId === null || sections.length === 0) return base;
    const ids = matchIds(card, sections, pageOffset);
    if (ids.length === 0) return base;
    return { ...base, material: materialId, sections: ids };
  });
}
