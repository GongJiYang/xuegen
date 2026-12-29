import {
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
} from "react";
import type { CanvasLearningRef, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { useViewMode } from "../../core/canvas/view-mode.js";
import { useCourseLine } from "../../core/canvas/use-course-line.js";
import {
  courseLineStrings,
  finishedPartOf,
  type CourseLine,
} from "../../core/canvas/course-line.js";
import type { FinishState } from "../../core/canvas/finish-store.js";
import type { CanvasPageLessonState } from "./canvas-page-lesson.js";
import { CourseSwitchMenu } from "./canvas-course-menu.js";
import { CourseLineFinishedPart } from "./canvas-course-line-finished.js";
import { InlineText } from "./inline-text.js";

function LessonLineContent({
  line,
  suffix,
}: {
  line: CourseLine;
  suffix: string | null;
}): JSX.Element {
  const lesson = line.lesson;
  const done = line.status === "done";
  const learning = line.status === "learning";
  if (line.status === "all-done" || lesson === null) {
    return <span className="bear-course-line-label">{courseLineStrings.allDone}</span>;
  }
  return (
    <>
      {learning ? (
        <span className="bear-course-line-label">{courseLineStrings.learning}</span>
      ) : done ? (
        <span className="bear-course-line-mark" data-mark={lesson.mark}>
          {lesson.symbol}
        </span>
      ) : (
        <span className="bear-course-line-label">{courseLineStrings.next}</span>
      )}
      {" "}
      <span className="bear-course-line-main">
        <span className="bear-course-line-id">{lesson.id}</span>
        {" "}
        <span className="bear-course-line-topic">
          <InlineText text={lesson.topic} />
        </span>
      </span>
      {line.dateText !== "" && (
        <>
          {" "}
          <span className="bear-course-line-date">· {line.dateText}</span>
        </>
      )}
      {suffix !== null && (
        <>
          {" "}
          <span className="bear-course-line-date">· {suffix}</span>
        </>
      )}
    </>
  );
}

export function CanvasCourseLine({
  subject,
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
}: {
  subject: string | null;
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
}): JSX.Element | null {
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
  const present = pending || failed || shownLine !== null;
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
  if (shownLine === null) return null;
  const lesson = shownLine.lesson;
  const learningKey =
    learning === null || learning === undefined ? null : `${learning.course}/${learning.lesson}`;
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
    lesson !== null &&
    lesson.id === finishedPart.id &&
    learning !== null &&
    learning !== undefined &&
    learning.course === shownLine.course.slug;
  const canStudy =
    lesson !== null &&
    !sameLesson &&
    (shownLine.canStudy || (isLearning && !allTaught && writing === null && cards === 0));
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
