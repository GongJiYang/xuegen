import type { MaterialSection } from "../../shared/material.js";
import { parsePagesLabel } from "../../shared/canvas-concept.js";
import { extractSectionNumber, type CourseCard } from "./select.js";

function labelNumber(label: string): string {
  const match = label.trim().match(/^§?\s*(\d+(?:\.\d+)*)/);
  return match?.[1] ?? label.trim();
}

function rangesOverlap(
  left: { from: number; to: number },
  right: { from: number; to: number },
): boolean {
  return left.from <= right.to && right.from <= left.to;
}

function matchIds(
  card: CourseCard,
  sections: readonly MaterialSection[],
): string[] {
  const found = new Set<string>();
  const numbers = new Set(card.sectionLabels.map(labelNumber));
  for (const section of sections) {
    const number = extractSectionNumber(section.title);
    if (number !== null && numbers.has(number)) found.add(section.id);
  }
  if (found.size === 0) {
    const ranges = parsePagesLabel(card.pages);
    if (ranges.length > 0) {
      for (const section of sections) {
        if (section.from === undefined || section.to === undefined) continue;
        const bounds = { from: section.from, to: section.to };
        if (ranges.some((range) => rangesOverlap(range, bounds))) found.add(section.id);
      }
    }
  }
  return sections.filter((section) => found.has(section.id)).map((section) => section.id);
}

export function attachMaterialSections(
  cards: readonly CourseCard[],
  materialId: string | null,
  sections: readonly MaterialSection[],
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
    const ids = matchIds(card, sections);
    if (ids.length === 0) return base;
    return { ...base, material: materialId, sections: ids };
  });
}
