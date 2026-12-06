/** 把知识点按页码挂到节上：跨章 / 页外的段不挂，同一节只挂一次。 */

import type { SubjectOutlineConcept } from "@shared/subject-outline.js";
import { compareText } from "@shared/text-order.js";
import { overlaps, pagesLabel } from "./page-ranges.js";
import type { BaseChapter, BaseSection, ConceptChip } from "./outline-view.js";

function chapterOf(chapters: BaseChapter[], page: number): BaseChapter | undefined {
  return chapters.find((chapter) => page >= chapter.from && page <= chapter.to);
}

export function conceptsFor(
  target: BaseSection,
  book: string,
  concepts: SubjectOutlineConcept[],
  chapters: BaseChapter[],
): ConceptChip[] {
  const chips: ConceptChip[] = [];
  const seen = new Set<string>();
  for (const concept of concepts) {
    if (seen.has(concept.path)) continue;
    const ranges = concept.refs.filter((ref) => {
      if (ref.book !== book) return false;
      const from = chapterOf(chapters, ref.from);
      const to = chapterOf(chapters, ref.to);
      if (from === undefined || to === undefined || from !== to) return false;
      return overlaps(ref, target);
    });
    if (ranges.length === 0) continue;
    seen.add(concept.path);
    chips.push({
      title: concept.title,
      path: concept.path,
      pages: pagesLabel(ranges),
    });
  }
  return chips.sort((a, b) => compareText(a.title, b.title));
}
