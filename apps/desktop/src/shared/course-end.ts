export interface CourseEndLesson {
  id: string;
  content: string;
}

export interface CourseEndResult {
  slug: string;
  lesson: CourseEndLesson;
  heading: string;
  next: { id: string; date: string } | null;
}

export interface CourseRecordSummary {
  lesson: string | null;
  state: "done" | "partial" | "unverified";
  reached: string;
  left: string;
  next: string;
}

export type CourseEndRequest =
  | { kind: "course.end"; slug: string; today: string; lesson?: string }
  | { kind: "course.record"; slug: string; id: string };

export interface CourseEndResponseMap {
  "course.end": CourseEndResult;
  "course.record": CourseRecordSummary | null;
}
