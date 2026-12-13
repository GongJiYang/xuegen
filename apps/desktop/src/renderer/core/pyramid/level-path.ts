import type { SubjectOutlineView } from "../subject/outline-view.js";
import { pyramidStrings } from "./strings.js";

export function conceptLevel(
  view: SubjectOutlineView,
  subjectTitle: string,
  conceptPath: string,
): string | null {
  const course = view.courses.find((item) => item.book !== null);
  if (course === undefined) return null;
  for (const chapter of course.chapters) {
    for (const section of chapter.sections) {
      const found = section.concepts.some((concept) => concept.path === conceptPath);
      if (!found) continue;
      return pyramidStrings.path([
        subjectTitle,
        `${chapter.label} ${chapter.title}`,
        `${section.label} ${section.title}`,
      ]);
    }
  }
  return null;
}
