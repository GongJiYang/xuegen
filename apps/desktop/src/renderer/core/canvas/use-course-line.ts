import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type { CourseToday } from "@shared/course-today.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import type { SubjectOutline } from "@shared/subject-outline.js";
import * as client from "../client.js";
import { useBoardResource, type LoadResult } from "../board/use-resource.js";
import { lessonIdOfSession } from "../board/lesson-sessions.js";
import type { AsyncState } from "../board/state.js";
import { todayKey } from "../today.js";
import { courseLineOf, type CourseLine, type CourseLineSelection } from "./course-line.js";

interface CourseLineData {
  subject: string;
  outline: SubjectOutline;
  courseToday: CourseToday[];
}

interface PickState {
  subject: string | null;
  courseSlug: string | null;
  lessonId: string | null;
  lessonWasDone: boolean;
}

export interface CourseLineInput {
  learning?: CanvasLearningRef | null | undefined;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
}

export interface CourseLineResource {
  state: AsyncState<CourseLine | null>;
  line: CourseLine | null;
  reload(): void;
  selectCourse(courseSlug: string): void;
  selectLesson(courseSlug: string, lessonId: string): void;
  clearSelection(): void;
}

function emptyPick(subject: string | null): PickState {
  return { subject, courseSlug: null, lessonId: null, lessonWasDone: false };
}

function lessonDoneIn(data: CourseLineData, courseSlug: string | null, lessonId: string): boolean | null {
  if (courseSlug === null) return null;
  const course = data.outline.courses.find((item) => item.slug === courseSlug);
  if (course === undefined) return null;
  const lesson = course.lessons.find((item) => item.id === lessonId);
  if (lesson === undefined) return null;
  return lesson.done === true;
}

function effectiveSelectionOf(
  data: CourseLineData,
  pick: PickState,
  subject: string | null,
): CourseLineSelection | null {
  if (pick.subject !== subject) return null;
  if (pick.courseSlug === null && pick.lessonId === null) return null;
  let lessonId = pick.lessonId;
  if (lessonId !== null) {
    const done = lessonDoneIn(data, pick.courseSlug, lessonId);
    if (done === null || (done && !pick.lessonWasDone)) lessonId = null;
  }
  return { courseSlug: pick.courseSlug, lessonId };
}

export function useCourseLine(subject: string | null, enabled = true, input?: CourseLineInput | undefined): CourseLineResource {
  const today = todayKey();
  const learning = input?.learning ?? null;
  const lessons = input?.lessons ?? null;
  const courseFiles = input?.courseFiles;
  const courseLessonSessions = input?.courseLessonSessions;
  const blocked = !enabled || subject === null;
  const resource = useBoardResource<CourseLineData | null>(() => {
    if (blocked || subject === null) return Promise.resolve({ ok: true as const, data: null });
    return Promise.all([
      client.data({ kind: "subject.outline", subject, today }),
      client.data({ kind: "course.today", today }),
    ]).then(([outline, courseToday]): LoadResult<CourseLineData | null> => {
      if (!outline.ok) return { ok: false, code: outline.code, error: outline.error };
      if (!courseToday.ok) return { ok: false, code: courseToday.code, error: courseToday.error };
      return { ok: true, data: { subject, outline: outline.data, courseToday: courseToday.data } };
    });
  }, [subject, today, blocked]);

  const [pick, setPick] = useState<PickState>(() => emptyPick(subject));
  const currentData =
    resource.state.status === "ready" &&
    resource.state.value !== null &&
    resource.state.value.subject === subject
      ? resource.state.value
      : null;
  let activePick = pick.subject === subject ? pick : emptyPick(subject);
  if (currentData !== null && activePick.lessonId !== null) {
    const done = lessonDoneIn(currentData, activePick.courseSlug, activePick.lessonId);
    if (done === null || (done && !activePick.lessonWasDone)) {
      activePick = { ...activePick, lessonId: null, lessonWasDone: false };
    }
  }
  if (activePick !== pick) setPick(activePick);

  const dataRef = useRef<CourseLineData | null>(currentData);
  useEffect(() => {
    dataRef.current = currentData;
  });

  const selection = useMemo(
    () => (currentData === null ? null : effectiveSelectionOf(currentData, activePick, subject)),
    [currentData, activePick, subject],
  );

  const lineContext = useMemo(() => {
    if (currentData === null) return null;
    const opened: Record<string, string | null> = {};
    for (const course of currentData.outline.courses) {
      opened[course.slug] = lessonIdOfSession(courseLessonSessions, course.slug, courseFiles?.[course.slug], today);
    }
    return { learning, lessons, opened };
  }, [currentData, today, learning, lessons, courseFiles, courseLessonSessions]);

  const line = useMemo(() => {
    if (currentData === null || lineContext === null) return null;
    return courseLineOf(currentData.outline, currentData.courseToday, today, selection, lineContext);
  }, [currentData, today, selection, lineContext]);

  const selectCourse = useCallback(
    (courseSlug: string): void => {
      setPick({ subject, courseSlug, lessonId: null, lessonWasDone: false });
    },
    [subject],
  );

  const selectLesson = useCallback(
    (courseSlug: string, lessonId: string): void => {
      const data = dataRef.current;
      const wasDone = data !== null && lessonDoneIn(data, courseSlug, lessonId) === true;
      setPick({ subject, courseSlug, lessonId, lessonWasDone: wasDone });
    },
    [subject],
  );

  const clearSelection = useCallback((): void => {
    setPick(emptyPick(subject));
  }, [subject]);

  const reloadResource = resource.reload;
  const reload = useCallback((): void => {
    if (blocked) return;
    reloadResource();
  }, [blocked, reloadResource]);

  const state: AsyncState<CourseLine | null> = blocked
    ? { status: "ready", value: null }
    : resource.state.status === "error"
      ? resource.state
      : resource.state.status === "ready" && resource.state.value?.subject === subject
        ? { status: "ready", value: line }
        : resource.state.status === "ready"
          ? { status: "loading" }
          : resource.state;

  return {
    state,
    line: state.status === "ready" ? state.value : null,
    reload,
    selectCourse,
    selectLesson,
    clearSelection,
  };
}
