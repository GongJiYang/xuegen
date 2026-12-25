import type { SubjectStructure } from "@shared/subject-structure.js";
import { useBoardResource } from "../board/use-resource.js";
import type { AsyncState } from "../board/state.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import {
  courseTodayBySlug,
  doneTodayOf,
  lessonByIdOf,
  openLessonOf,
  type CourseTodayMap,
} from "../board/course-today.js";
import { useCourseToday } from "../board/use-course-today.js";
import { alignToday, structureLessonTarget } from "./lesson.js";

export interface StructureResource {
  state: AsyncState<SubjectStructure>;
}

function alignedFor(
  data: SubjectStructure,
  map: CourseTodayMap,
  slug: string,
  lesson: string | null,
  today: string,
): SubjectStructure {
  const entry = map[slug];
  if (entry === undefined) {
    if (lesson === null) return data;
    const fromStructure = structureLessonTarget(data, lesson);
    return fromStructure === null ? { ...data, today: null } : alignToday(data, fromStructure, today);
  }
  if (lesson !== null) {
    const fromCourse = lessonByIdOf(map, slug, lesson);
    if (fromCourse !== null) return alignToday(data, fromCourse, today);
    const fromStructure = structureLessonTarget(data, lesson);
    if (fromStructure !== null) return alignToday(data, fromStructure, today);
    return { ...data, today: null };
  }
  const open = openLessonOf(map, slug);
  if (open !== null) return alignToday(data, open, today);
  const done = entry.archived ? null : doneTodayOf(map, slug);
  return done === null ? data : alignToday(data, done, today);
}

export function useStructure(subject: string | null, lesson?: string | null): StructureResource {
  const today = todayKey();
  const courseToday = useCourseToday(today, subject !== null);
  const map = courseTodayBySlug(courseToday.state.status === "ready" ? courseToday.state.value : null);
  const resource = useBoardResource<SubjectStructure | null>(() => {
    if (subject === null) return Promise.resolve({ ok: true, data: null } as const);
    return client.data({ kind: "subject.structure", subject, today });
  }, [subject, today]);
  const loaded = resource.state;
  if (loaded.status !== "ready") return { state: loaded };
  if (loaded.value === null) return { state: { status: "loading" } };
  const course = loaded.value.course;
  const named = typeof lesson === "string" && lesson !== "" ? lesson : null;
  const aligned =
    course === null ? loaded.value : alignedFor(loaded.value, map, course.slug, named, today);
  const state: AsyncState<SubjectStructure> = { status: "ready", value: aligned };
  return { state };
}
