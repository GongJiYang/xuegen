import {
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
} from "react";
import type { CanvasDoc, CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { useViewMode } from "../../core/canvas/view-mode.js";
import { useCourseLine } from "../../core/canvas/use-course-line.js";
import {
  courseLineStrings,
  finishedPartOf,
  freePartOf,
} from "../../core/canvas/course-line.js";
import type { FinishState } from "../../core/canvas/finish-store.js";
import { getTeachRequest, teachKey, useTeachRequestsVersion } from "../../core/canvas/teach-store.js";
import type { CanvasPageLessonState } from "./canvas-page-lesson.js";
import { CourseSwitchMenu } from "./canvas-course-menu.js";
import { CourseLineFinishedPart } from "./canvas-course-line-finished.js";
import { CourseLineFreeRow } from "./canvas-course-line-free.js";
import { LessonLineContent } from "./canvas-course-line-lesson.js";

export function CanvasCourseLine({
  subject,
  canvasId,
  doc,
  enabled = true,
  learning,
  lessons,
  courseFiles,
  courseLessonSessions,
  onStudyCourse,
  agentReady = false,
  onPresentChange,
  lessonState,
  startingLesson = false,
  onStartLesson,
  onStopLesson,
  finishState,
  onFinish,
  onRetry,
  onUndo,
  onAssign,
  onSkip,
}: {
  subject: string | null;
  canvasId?: string | undefined;
  doc?: CanvasDoc | null | undefined;
  enabled?: boolean | undefined;
  learning?: CanvasLearningRef | null | undefined;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onPresentChange?: ((present: boolean) => void) | undefined;
  lessonState?: CanvasPageLessonState | null | undefined;
  startingLesson?: boolean | undefined;
  onStartLesson?: ((courseSlug: string, lessonId: string) => void) | undefined;
  onStopLesson?: (() => void) | undefined;
  finishState?: FinishState | null | undefined;
  onFinish?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onUndo?: (() => void) | undefined;
  onAssign?: ((course: string, lesson: string) => void) | undefined;
  onSkip?: (() => void) | undefined;
}): JSX.Element | null {
  useTeachRequestsVersion();
  const courseOn = useCanvasPlugin("course");
  const teachOn = useCanvasPlugin("teach");
  const viewOnly = useViewMode("page");
  const active = enabled && courseOn && subject !== null && !viewOnly;
  const { state, line, reload, selectCourse, selectLesson } = useCourseLine(subject, active, {
    learning,
    lessons,
    courseFiles,
    courseLessonSessions,
  });
  const pending = active && state.status === "loading";
  const failed = active && state.status === "error";
  const shownLine = active && state.status === "ready" ? line : null;
  const free = doc?.xuegen.free;
  const freeInfo = free === undefined ? null : freePartOf(free, doc);
  const freeKey =
    free === undefined || canvasId === undefined
      ? null
      : teachKey(canvasId, free.material, free.section);
  const freeWriting = freeKey !== null && getTeachRequest(freeKey).pendingNext;
  const freeShown = freeInfo !== null && free !== undefined && (freeInfo.cards > 0 || freeWriting);
  const present = pending || failed || shownLine !== null || freeShown;
  const learningKey =
    learning === null || learning === undefined ? null : `${learning.course}/${learning.lesson}`;
  const studyingRef = useRef(false);
  const [studying, setStudying] = useState(false);
  useLayoutEffect(() => {
    onPresentChange?.(present);
  }, [onPresentChange, present]);
  if (!present) return null;
  if (pending) {
    return <div className="bear-course-line bear-course-line-pending" aria-hidden="true" />;
  }
  if (failed) {
    return (
      <div className="bear-course-line" role="group" aria-label={courseLineStrings.label}>
        <p className="bear-course-line-text">
          <span className="bear-course-line-label">{courseLineStrings.loadFailed}</span>
        </p>
        <div className="bear-course-line-actions">
          <button type="button" className="bear-btn bear-btn-secondary" onClick={reload}>
            {courseLineStrings.retry}
          </button>
        </div>
      </div>
    );
  }
  if (freeShown && free !== undefined && freeInfo !== null && shownLine !== null) {
    return (
      <CourseLineFreeRow
        line={shownLine}
        free={free}
        info={freeInfo}
        writing={freeWriting}
        learningKey={learningKey}
        lessons={lessons}
        canvasId={canvasId}
        onSelectCourse={selectCourse}
        onSelectLesson={selectLesson}
        onStopLesson={onStopLesson}
        onAssign={onAssign}
        onSkip={onSkip}
      />
    );
  }
  if (shownLine === null) return null;
  const lesson = shownLine.lesson;
  const finishedPart = finishedPartOf(learningKey, lessons, finishState);
  const isLearning = finishedPart === null && shownLine.status === "learning";
  const cards = isLearning ? (lessonState?.cards ?? 0) : 0;
  const writing = isLearning ? (lessonState?.writing ?? null) : null;
  const allTaught = isLearning && lessonState?.finished === true;
  const suffix =
    !isLearning || lessonState === null || lessonState === undefined
      ? null
      : writing !== null
        ? courseLineStrings.writingCount(writing)
        : allTaught
          ? courseLineStrings.finished
          : cards > 0
            ? courseLineStrings.cardCount(cards)
            : null;
  const showStop = isLearning && lesson !== null && writing !== null;
  const sameLesson =
    finishedPart !== null &&
    !finishedPart.partial &&
    lesson !== null &&
    lesson.id === finishedPart.id &&
    learning !== null &&
    learning !== undefined &&
    learning.course === shownLine.course.slug;
  const canStudy =
    lesson !== null &&
    !sameLesson &&
    (shownLine.canStudy ||
      finishedPart?.partial === true ||
      (isLearning && !allTaught && writing === null && cards === 0));
  const showFinish = finishedPart === null && isLearning && lesson !== null && cards > 0;
  const finishStarting = finishState?.phase === "starting";
  const finishUndoing = finishedPart?.phase === "undoing";
  const showFinishRetry = finishedPart !== null && finishedPart.retryable;
  const showFinishUndo =
    finishedPart !== null && finishedPart.phase !== "none" && finishedPart.undoable;
  const busy = startingLesson || studying;
  const studyDisabled = !agentReady || onStudyCourse === undefined || busy || !teachOn;
  const study = (): void => {
    if (lesson === null || studyDisabled) return;
    if (onStartLesson !== undefined) {
      onStartLesson(shownLine.course.slug, lesson.id);
      return;
    }
    if (studyingRef.current) return;
    studyingRef.current = true;
    setStudying(true);
    onStudyCourse?.(shownLine.course.slug, lesson.id);
  };
  const finish = (): void => {
    if (finishStarting || onFinish === undefined) return;
    onFinish();
  };
  return (
    <div className="bear-course-line" role="group" aria-label={courseLineStrings.label}>
      <p className="bear-course-line-text">
        {finishedPart !== null ? (
          <>
            <CourseLineFinishedPart finished={finishedPart} />
            {!sameLesson && (
              <>
                {" "}
                <span className="bear-course-line-sep">{courseLineStrings.separator}</span>
                {" "}
                <span className="bear-course-line-next">
                  <LessonLineContent line={shownLine} suffix={null} />
                </span>
              </>
            )}
          </>
        ) : (
          <LessonLineContent line={shownLine} suffix={suffix} />
        )}
      </p>
      <div className="bear-course-line-actions">
        {showFinishRetry && (
          <button
            type="button"
            className="bear-btn bear-btn-secondary"
            disabled={finishUndoing}
            onClick={onRetry}
          >
            {courseLineStrings.retry}
          </button>
        )}
        {showFinishUndo && (
          <button
            type="button"
            className="bear-btn bear-btn-secondary"
            disabled={finishUndoing}
            onClick={onUndo}
          >
            {courseLineStrings.undo}
          </button>
        )}
        <CourseSwitchMenu
          line={shownLine}
          onSelectCourse={selectCourse}
          onSelectLesson={selectLesson}
        />
        {showStop && (
          <button type="button" className="bear-btn bear-btn-secondary" onClick={onStopLesson}>
            {courseLineStrings.stop}
          </button>
        )}
        {showFinish && (
          <button
            type="button"
            className={`bear-btn ${allTaught ? "bear-btn-primary" : "bear-btn-secondary"}`}
            disabled={finishStarting || onFinish === undefined}
            onClick={finish}
          >
            {courseLineStrings.finish}
          </button>
        )}
        {canStudy && (
          <button
            type="button"
            className="bear-btn bear-btn-primary"
            disabled={studyDisabled}
            title={!teachOn ? courseLineStrings.teachOffHint : undefined}
            onClick={study}
          >
            {courseLineStrings.studyLesson}
          </button>
        )}
      </div>
    </div>
  );
}
