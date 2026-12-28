import type { SubjectOutlineCourse } from "./subject-outline.js";
import type { ShelfOverview } from "./shelf-overview.js";

export interface LessonBookSection {
  label: string;
  title: string;
}

export interface LessonPageRange {
  from: number;
  to: number;
}

interface TocUnit extends LessonPageRange {
  label: string;
  title: string;
}

export function pagesOverlap(left: LessonPageRange, right: LessonPageRange): boolean {
  return left.from <= right.to && right.from <= left.to;
}

export function overlappingSources<T extends LessonPageRange>(
  sources: readonly T[],
  target: LessonPageRange,
): T[] {
  return sources.filter((source) => pagesOverlap(source, target));
}

function tocUnitsOf(overview: ShelfOverview): TocUnit[] {
  const units: TocUnit[] = [];
  for (const chapter of overview.toc) {
    if (chapter.sections.length === 0) {
      units.push({
        label: chapter.label,
        title: chapter.title,
        from: chapter.from,
        to: chapter.to,
      });
      continue;
    }
    for (const section of chapter.sections) {
      units.push({
        label: section.label,
        title: section.title,
        from: section.from,
        to: section.to,
      });
    }
  }
  return units;
}

export function sectionsForLesson(
  course: SubjectOutlineCourse,
  lessonId: string,
): LessonBookSection[] {
  if (course.book === null || course.overview === null) return [];
  if (!course.lessons.some((lesson) => lesson.id === lessonId)) return [];
  const overview = course.overview;
  const sources = overview.sections.filter((source) =>
    source.lessons.some((lesson) => lesson.id === lessonId),
  );
  if (sources.length === 0) return [];
  const out: LessonBookSection[] = [];
  const seen = new Set<string>();
  for (const unit of tocUnitsOf(overview)) {
    if (!sources.some((source) => pagesOverlap(source, unit))) continue;
    const key = `${unit.label}\u0000${unit.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: unit.label, title: unit.title });
  }
  return out;
}

export const lessonSections = sectionsForLesson;
