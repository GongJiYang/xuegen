/** 知识点页签的行：出处书 + 页码、落在哪次课。 */

import type {
  SubjectOutline,
  SubjectOutlineConcept,
  SubjectOutlineCourse,
} from "@shared/subject-outline.js";
import { compareText } from "@shared/text-order.js";
import { contains, pagesLabel } from "./page-ranges.js";
import { subjectStrings } from "./strings.js";
import type { CourseOutline } from "./outline-view.js";

export interface ConceptRow {
  title: string;
  path: string;
  cites: string;
  lesson: string;
  noPages: boolean;
}

interface ConceptMatch {
  row: ConceptRow;
  date: string | null;
}

function conceptMatch(
  concept: SubjectOutlineConcept,
  courses: SubjectOutlineCourse[],
  outlines: CourseOutline[],
): ConceptMatch {
  const owner = courses.find(
    (course) => course.book !== null && concept.refs.some((ref) => ref.book === course.book),
  );
  if (owner === undefined || owner.book === null) {
    return {
      row: {
        title: concept.title,
        path: concept.path,
        cites: "",
        lesson: subjectStrings.outside,
        noPages: concept.noPages,
      },
      date: null,
    };
  }
  const refs = concept.refs
    .filter((ref) => ref.book === owner.book)
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const outline = outlines.find((item) => item.slug === owner.slug);
  const short = outline?.short ?? owner.book;
  const cites = refs.length === 0 ? "" : `${short} ${pagesLabel(refs)}`;
  const first = refs[0];
  const section =
    first === undefined
      ? undefined
      : outline?.chapters
          .flatMap((chapter) => chapter.sections)
          .find((item) => contains(item, first.from));
  const byLesson = (a: { date: string; id: string }, b: { date: string; id: string }): number =>
    compareText(a.date, b.date) || compareText(a.id, b.id);
  const lessons = section?.lessons ?? [];
  const done = lessons.filter((lesson) => lesson.state === "done").sort(byLesson);
  const doneLesson = done[0];
  const partial =
    doneLesson === undefined
      ? lessons.filter((lesson) => lesson.state === "partial").sort(byLesson)[0]
      : undefined;
  return {
    row: {
      title: concept.title,
      path: concept.path,
      cites,
      lesson:
        doneLesson !== undefined
          ? `${doneLesson.id} · ${doneLesson.dateLabel}`
          : partial !== undefined
            ? subjectStrings.lessonPartial(partial.id)
            : subjectStrings.outside,
      noPages: concept.noPages,
    },
    date: (doneLesson ?? partial)?.date ?? null,
  };
}

/** 每个概念一行；有课次的按课次日期倒序，`课外` 的排最后。 */
export function conceptRows(outline: SubjectOutline, courses: CourseOutline[]): ConceptRow[] {
  return outline.concepts
    .map((concept) => conceptMatch(concept, outline.courses, courses))
    .sort((a, b) => {
      if (a.date !== null && b.date !== null) {
        return compareText(b.date, a.date) || compareText(a.row.title, b.row.title);
      }
      if (a.date !== null) return -1;
      if (b.date !== null) return 1;
      return compareText(a.row.title, b.row.title);
    })
    .map((match) => match.row);
}
