import type { SubjectStructure } from "@shared/subject-structure.js";
import { useBoardResource } from "../board/use-resource.js";
import type { AsyncState } from "../board/state.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { courseTodayBySlug } from "../board/course-today.js";
import { useCourseToday } from "../board/use-course-today.js";
import { alignToday } from "./lesson.js";

export interface StructureResource {
  state: AsyncState<SubjectStructure>;
}

export function useStructure(subject: string | null): StructureResource {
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
  const aligned = alignToday(loaded.value, course === null ? undefined : map[course.slug]?.todayLesson, today);
  const state: AsyncState<SubjectStructure> = { status: "ready", value: aligned };
  return { state };
}
