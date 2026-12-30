import type {
  CanvasDoc,
  CanvasFreeSection,
  CanvasLearningRef,
  CanvasLessonEntry,
} from "@shared/canvas-doc.js";
import { sectionCards, sectionProgress } from "@shared/canvas-lesson-content.js";
import type { CourseToday } from "@shared/course-today.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import { currentLessonOf } from "../board/current-lesson.js";
import { courseTodayBySlug, lessonDoneOf, type CourseTodayMap } from "../board/course-today.js";
import {
  activeCoursesOf,
  courseLineMarks,
  rowForLesson,
  statusForRow,
  type ActiveCourse,
} from "./course-line-rows.js";
import type { FinishState } from "./finish-store.js";
import { materialOf } from "./material-view.js";

export type CourseLineMark = "done" | "partial" | "todo";
export type CourseLineStatus = "next" | "learning" | "done" | "all-done";

export const courseLineStrings = {
  label: "课程进度",
  next: "下一节",
  learning: "在学",
  switchLesson: "换一节",
  studyLesson: "学这节",
  stop: "停下",
  cardCount: (n: number): string => `第 ${n} 张`,
  writingCount: (n: number): string => `在写第 ${n} 张`,
  finished: "讲完了",
  teachOffHint: "先在插件里打开讲课",
  partial: "学了一半",
  today: "今天",
  scheduled: (monthDay: string): string => `排在 ${monthDay}`,
  learned: "学过了",
  markDone: courseLineMarks.done,
  markPartial: courseLineMarks.partial,
  markTodo: courseLineMarks.todo,
  unlearnedGroup: "没学的",
  learnedGroup: "学过的",
  allDone: "这门课学完了",
  loadFailed: "课程进度没读出来",
  retry: "再试一次",
  finish: "学完了",
  undo: "撤销",
  finishWriting: "正在写学习记录",
  finishFailedPrefix: "学习记录没写成：",
  dot: "·",
  separator: "｜",
  notInLesson: "不在课次里",
  assignWhich: "算进哪一节",
  assignNone: "不算进课次",
  progressUnchanged: "进度不变",
  findingLesson: "在找是哪一节…",
} as const;

export interface CourseLineLesson {
  id: string;
  topic: string;
  date: string;
  dateLabel: string;
  mark: CourseLineMark;
  symbol: string;
  done: boolean;
  partial: boolean;
}

export interface CourseLineMenuCourse {
  slug: string;
  title: string;
  unlearned: readonly CourseLineLesson[];
  learned: readonly CourseLineLesson[];
}

export interface CourseLine {
  status: CourseLineStatus;
  course: { slug: string; title: string };
  lesson: CourseLineLesson | null;
  dateText: string;
  canStudy: boolean;
  menu: readonly CourseLineMenuCourse[];
}

export type CourseLineFinishedPhase = "none" | "writing" | "written" | "failed" | "undoing";

export interface CourseLineFinished {
  id: string;
  phase: CourseLineFinishedPhase;
  error: string | null;
  undoable: boolean;
  retryable: boolean;
  partial: boolean;
}

export interface CourseLineFree {
  label: string;
  cards: number;
  done: boolean;
}

export interface CourseLineSelection {
  courseSlug?: string | null | undefined;
  lessonId?: string | null | undefined;
}

export interface CourseLineContext {
  learning?: CanvasLearningRef | null | undefined;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  opened?: Readonly<Record<string, string | null>> | null | undefined;
}

function defaultCourseOf(
  courses: readonly ActiveCourse[],
  context: CourseLineContext | null | undefined,
  courseToday: CourseTodayMap,
): ActiveCourse {
  const learning = context?.learning ?? null;
  if (learning !== null && learning !== undefined) {
    const match = courses.find(
      (course) =>
        course.outline.slug === learning.course &&
        lessonDoneOf(courseToday, learning.course, learning.lesson) !== true,
    );
    if (match !== undefined) return match;
  }
  const opened = context?.opened ?? null;
  if (opened !== null && opened !== undefined) {
    const match = courses.find((course) => {
      const id = opened[course.outline.slug] ?? null;
      return id !== null && lessonDoneOf(courseToday, course.outline.slug, id) !== true;
    });
    if (match !== undefined) return match;
  }
  return (
    courses.find((course) => course.today.todayLesson !== null) ??
    courses.find((course) => course.today.defaultLesson !== null) ??
    courses[0]!
  );
}

function chosenCourseOf(
  courses: readonly ActiveCourse[],
  fallback: ActiveCourse,
  selection: CourseLineSelection | null | undefined,
): ActiveCourse {
  const slug = selection?.courseSlug ?? null;
  if (slug === null) return fallback;
  return courses.find((course) => course.outline.slug === slug) ?? fallback;
}

function resolveLesson(
  course: ActiveCourse,
  selection: CourseLineSelection | null | undefined,
  todayDate: string,
  context: CourseLineContext | null | undefined,
  courseToday: CourseTodayMap,
): { status: CourseLineStatus; lesson: CourseLineLesson | null } {
  const pickedId = selection?.lessonId ?? null;
  if (pickedId !== null) {
    const picked = rowForLesson(course, pickedId, todayDate, context);
    if (picked !== null) return statusForRow(picked, course.outline.slug, context);
  }
  const current = currentLessonOf({
    slug: course.outline.slug,
    learning: context?.learning ?? null,
    opened: context?.opened?.[course.outline.slug] ?? null,
    courseToday,
  });
  if (current === null) return { status: "all-done", lesson: null };
  const row = rowForLesson(course, current.id, todayDate, context);
  if (row === null) return { status: "all-done", lesson: null };
  return statusForRow(row, course.outline.slug, context);
}

function dateTextOf(
  status: CourseLineStatus,
  lesson: CourseLineLesson | null,
  todayDate: string,
): string {
  if (status === "learning") return "";
  if (status === "done") return courseLineStrings.learned;
  if (status === "all-done" || lesson === null) return "";
  if (lesson.partial) return courseLineStrings.partial;
  if (lesson.date === todayDate) return courseLineStrings.today;
  if (lesson.date !== "") return courseLineStrings.scheduled(lesson.date.slice(5));
  return "";
}

export function finishedPartOf(
  learningKey: string | null | undefined,
  lessons: Readonly<Record<string, CanvasLessonEntry>> | null | undefined,
  state: FinishState | null | undefined,
): CourseLineFinished | null {
  if (learningKey === null || learningKey === undefined || learningKey === "") return null;
  const at = learningKey.indexOf("/");
  if (at <= 0 || at === learningKey.length - 1) return null;
  const finish = lessons?.[learningKey]?.finish;
  const raw = state?.phase ?? "none";
  const active = raw === "writing" || raw === "written" || raw === "failed" || raw === "undoing";
  if (finish === undefined && !active) return null;
  const phase: CourseLineFinishedPhase = active ? raw : "none";
  const error =
    phase === "failed" || phase === "undoing" ? (state?.error ?? finish?.error ?? null) : null;
  const retryable = phase === "failed" || (phase === "undoing" && state?.retryable === true);
  return {
    id: learningKey.slice(at + 1),
    phase,
    error,
    undoable: finish?.undoable !== false,
    retryable,
    partial: finish?.partial === true || state?.partial === true,
  };
}

export function freePartOf(
  free: CanvasFreeSection | null | undefined,
  doc: CanvasDoc | null | undefined,
): CourseLineFree | null {
  if (free === null || free === undefined || doc === null || doc === undefined) return null;
  const materialNode = doc.nodes.find((node) => node.id === free.material && materialOf(node) !== null);
  return {
    label: free.label,
    cards: sectionCards(doc, free.material, free.section).length,
    done: materialNode !== undefined && sectionProgress(doc, materialNode, free.section).done,
  };
}

export function courseLineOf(
  outline: SubjectOutline | null | undefined,
  courseToday: readonly CourseToday[] | null | undefined,
  todayDate: string,
  selection?: CourseLineSelection | null,
  context?: CourseLineContext | null,
): CourseLine | null {
  if (outline === null || outline === undefined) return null;
  const todayMap = courseTodayBySlug(courseToday ?? []);
  const active = activeCoursesOf(outline, courseToday ?? [], todayDate, context);
  if (active.length === 0) return null;
  const fallback = defaultCourseOf(active, context, todayMap);
  const course = chosenCourseOf(active, fallback, selection);
  const { status, lesson } = resolveLesson(course, selection, todayDate, context, todayMap);
  return {
    status,
    course: { slug: course.outline.slug, title: course.outline.title },
    lesson,
    dateText: dateTextOf(status, lesson, todayDate),
    canStudy: status === "next",
    menu: active.map((item) => ({
      slug: item.outline.slug,
      title: item.outline.title,
      unlearned: item.unlearned,
      learned: item.learned,
    })),
  };
}
