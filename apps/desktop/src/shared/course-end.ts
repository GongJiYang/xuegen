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

export type CourseEndRequest = { kind: "course.end"; slug: string; today: string; lesson?: string };

export interface CourseEndResponseMap {
  "course.end": CourseEndResult;
}
