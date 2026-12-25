import type { ShelfOverview } from "./shelf-overview.js";

/** One `kind: "new"` schedule row of a course, as `domain.mjs outline` reports it. */
export interface SubjectOutlineLesson {
  id: string;
  date: string;
  plannedDate: string;
  done: boolean;
  /** 讲了一半：This Week / Today 有已勾的项，或 Learning Record 有记录但没写完成。 */
  partial?: boolean;
  content: string;
}

/** One course linked from the subject page, with its book overview. */
export interface SubjectOutlineCourse {
  slug: string;
  title: string;
  /** First `[[shelf/<slug>…]]` in the course page, or null. */
  book: string | null;
  lessons: SubjectOutlineLesson[];
  /** `shelf-overview.mjs overview` output; null without a readable book. */
  overview: ShelfOverview | null;
  skips: SubjectOutlineSkip[];
  archived?: boolean;
}

export interface SubjectOutlineSkip {
  title: string;
  chapters: number[];
  sections: string[];
  reason: string;
}

/** A page range that matched a book's source. */
export interface SubjectOutlineRef {
  book: string;
  from: number;
  to: number;
}

/** One concept page with the page ranges it covers. */
export interface SubjectOutlineConcept {
  path: string;
  title: string;
  refs: SubjectOutlineRef[];
  sources: string[];
  /** True when `sources` is empty or no range matched a book. */
  noPages: boolean;
}

/** `domain.mjs outline <vault> <subject> --json`. */
export interface SubjectOutline {
  subject: { id: string; title: string };
  courses: SubjectOutlineCourse[];
  concepts: SubjectOutlineConcept[];
}
