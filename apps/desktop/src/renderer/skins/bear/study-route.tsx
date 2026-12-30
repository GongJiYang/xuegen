import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasLearningRef } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import { useCourseToday } from "../../core/board/use-course-today.js";
import type { CourseTodayMap } from "../../core/board/course-today.js";
import { studyRouteOf, studyRouteStrings, type StudyRoute } from "../../core/board/study-route.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { todayKey } from "../../core/today.js";
import type { ShellProps } from "../contract.js";
import type { useShellCanvas } from "./shell-with-sidebar-canvas.js";
import type { DomainsSink } from "./tiles-context.js";

export interface StudyStartRequest {
  nonce: number;
  subjectId: string;
  course: string;
  lesson: string;
  fromPage: NavPage;
  failureNonce: number;
}

export interface StudyRouteView {
  pending: StudyStartRequest | null;
  consume(nonce: number): void;
  study(slug: string, lesson?: string): boolean;
  routeOf(slug: string, lesson?: string): StudyRoute;
  labelOf(slug: string, lesson: string | undefined, original: string): string;
}

export const StudyRouteContext = createContext<StudyRouteView | null>(null);

export function useStudyRouteView(): StudyRouteView | null {
  return useContext(StudyRouteContext);
}

interface CanvasStudySource {
  foldersInput: { canvasLearning: Readonly<Record<string, CanvasLearningRef | null>> };
  subjectOpen: {
    open(subjectId: string): void;
    cancel(): void;
    opened: { canvasId: string; subject: string } | null;
    failure: { subject: string; nonce: number } | null;
  };
}

interface ShellStudyInput {
  props: ShellProps;
  page: NavPage;
  domains: DomainsSink | null;
  canvas: CanvasStudySource;
}

function courseNameOf(
  props: ShellProps,
  courseToday: CourseTodayMap | null,
  slug: string,
): string {
  for (const state of [props.panels.today.courses, props.panels.progress.courses]) {
    if (state.status !== "ready") continue;
    const found = state.value.find((course) => course.slug === slug);
    if (found !== undefined) return found.title;
  }
  const row = props.sessions.courses?.find((course) => course.slug === slug);
  if (row !== undefined) return row.label;
  const todayCourse = courseToday?.[slug];
  if (todayCourse !== undefined) return todayCourse.title;
  return slug;
}

function learningFor(
  learningMap: Readonly<Record<string, CanvasLearningRef | null>>,
  slug: string,
): CanvasLearningRef | null {
  for (const item of Object.values(learningMap)) {
    if (item !== null && item !== undefined && item.course === slug) return item;
  }
  return null;
}

export function useShellStudyRoute({
  props,
  page,
  domains,
  canvas,
}: ShellStudyInput): { view: StudyRouteView; cancel(): void; study(slug: string, lesson?: string): boolean } {
  const today = todayKey();
  const externalToday = props.panels.today.courseToday ?? props.panels.progress.courseToday ?? null;
  const fallbackToday = useCourseToday(today, externalToday === null);
  const courseToday: CourseTodayMap | null =
    externalToday ?? (fallbackToday.state.status === "ready" ? fallbackToday.bySlug : null);
  const courseFiles = props.sessions.courseFiles;
  const courseLessonSessions: Record<string, CourseLessonSessions> | undefined =
    props.sessions.courseLessonSessions;
  const learningMap = canvas.foldersInput.canvasLearning;
  const opened = canvas.subjectOpen.opened;
  const failure = canvas.subjectOpen.failure;
  const openSubject = canvas.subjectOpen.open;
  const [pending, setPending] = useState<StudyStartRequest | null>(null);
  const pendingRef = useRef<StudyStartRequest | null>(null);
  const nonceRef = useRef(0);

  const cancel = useCallback((): void => {
    pendingRef.current = null;
    setPending(null);
  }, []);

  const consume = useCallback((nonce: number): void => {
    if (pendingRef.current?.nonce !== nonce) return;
    pendingRef.current = null;
    setPending(null);
  }, []);

  const routeOf = useCallback(
    (slug: string, lesson?: string): StudyRoute => {
      const courseFile = courseFiles?.[slug] ?? null;
      const canvasLearning = learningFor(learningMap, slug);
      return studyRouteOf({
        slug,
        lesson: lesson ?? null,
        courseName: courseNameOf(props, courseToday, slug),
        domains,
        courseToday,
        courseFile,
        courseLessonSessions,
        canvasLearning,
        today,
      });
    },
    [courseFiles, courseLessonSessions, courseToday, domains, learningMap, props, today],
  );

  const study = useCallback(
    (slug: string, lesson?: string): boolean => {
      const route = routeOf(slug, lesson);
      if (route.kind === "old") return false;
      if (route.kind === "open") {
        cancel();
        openSubject(route.subjectId);
        return true;
      }
      const current = pendingRef.current;
      if (
        current !== null &&
        current.subjectId === route.subjectId &&
        current.course === slug &&
        current.lesson === route.lessonId
      ) {
        return true;
      }
      nonceRef.current += 1;
      const request: StudyStartRequest = {
        nonce: nonceRef.current,
        subjectId: route.subjectId,
        course: slug,
        lesson: route.lessonId,
        fromPage: page,
        failureNonce: failure?.nonce ?? 0,
      };
      pendingRef.current = request;
      setPending(request);
      openSubject(route.subjectId);
      return true;
    },
    [cancel, failure, openSubject, page, routeOf],
  );

  useEffect(() => {
    const current = pendingRef.current;
    if (current === null) return;
    if (page !== current.fromPage && page !== "canvas") cancel();
  }, [page, cancel]);

  useEffect(() => {
    const current = pendingRef.current;
    if (current === null || opened === null) return;
    if (opened.subject !== current.subjectId) cancel();
  }, [opened, cancel]);

  useEffect(() => {
    const current = pendingRef.current;
    if (current === null || failure === null) return;
    if (failure.subject === current.subjectId && failure.nonce > current.failureNonce) cancel();
  }, [failure, cancel]);

  useEffect(
    () => () => {
      pendingRef.current = null;
    },
    [],
  );

  const view = useMemo<StudyRouteView>(
    () => ({
      pending,
      consume,
      study,
      routeOf,
      labelOf: (slug, lesson, original) => {
        const route = routeOf(slug, lesson);
        if (route.kind === "old") return route.opened ? studyRouteStrings.finishOld : original;
        if (route.kind === "open") {
          return route.loading ? studyRouteStrings.study : studyRouteStrings.open;
        }
        return route.studying ? studyRouteStrings.again : studyRouteStrings.study;
      },
    }),
    [pending, consume, study, routeOf],
  );

  return { view, cancel, study };
}

export function withStudyCancel(
  canvas: ReturnType<typeof useShellCanvas>,
  cancel: () => void,
): ReturnType<typeof useShellCanvas> {
  const subjectOpen = {
    ...canvas.subjectOpen,
    open: (subjectId: string): void => {
      cancel();
      canvas.subjectOpen.open(subjectId);
    },
    cancel: (): void => {
      cancel();
      canvas.subjectOpen.cancel();
    },
  };
  return {
    ...canvas,
    subjectOpen,
    foldersInput: { ...canvas.foldersInput, openSubjectCanvas: subjectOpen.open },
  };
}

export function withStudyCancelSessions(props: ShellProps, cancel: () => void): ShellProps {
  const tabs =
    props.tabs === null
      ? null
      : {
          ...props.tabs,
          onPick: (key: string): void => {
            cancel();
            props.tabs?.onPick(key);
          },
        };
  const onOpenCourse = props.sessions.onOpenCourse;
  return {
    ...props,
    tabs,
    sessions: {
      ...props.sessions,
      onPick: (file: string): void => {
        cancel();
        props.sessions.onPick(file);
      },
      onNew: (): void => {
        cancel();
        props.sessions.onNew();
      },
      ...(onOpenCourse === undefined
        ? {}
        : {
            onOpenCourse: (slug: string, lesson?: string): void => {
              cancel();
              onOpenCourse(slug, lesson);
            },
          }),
    },
  };
}
