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

export interface CourseFinishResult {
  slug: string;
  record: string;
  heading: string;
  lesson: CourseEndLesson;
  done: boolean;
  next: { id: string; date: string } | null;
  existing: boolean;
  undoable: boolean;
}

export interface CourseUnfinishResult {
  restored: string[];
  removed: string[];
  keptCards: string[];
}

export interface CourseFeedback {
  amount: string;
  level: string;
}

export interface CourseFeedbackResult {
  slug: string;
  record: string;
  amount: string;
  level: string;
  changed: boolean;
  undoable: boolean;
}

export interface CourseRecordStatus {
  exists: boolean;
  pending: boolean;
  done: boolean;
  verified: boolean;
  left: string | null;
  summary: CourseRecordSummary | null;
  text: string | null;
  feedback: CourseFeedback | null;
}

export type CourseEndRequest =
  | { kind: "course.end"; slug: string; today: string; lesson?: string }
  | { kind: "course.record"; slug: string; id: string }
  | { kind: "course.finish"; slug: string; lesson: string; today: string; unanswered: boolean; left?: string; partial?: true }
  | { kind: "course.unfinish"; slug: string; record: string }
  | { kind: "course.recordStatus"; slug: string; record: string }
  | { kind: "course.feedback"; slug: string; record: string; amount: string; level: string };

export interface CourseEndResponseMap {
  "course.end": CourseEndResult;
  "course.record": CourseRecordSummary | null;
  "course.finish": CourseFinishResult;
  "course.unfinish": CourseUnfinishResult;
  "course.recordStatus": CourseRecordStatus;
  "course.feedback": CourseFeedbackResult;
}
