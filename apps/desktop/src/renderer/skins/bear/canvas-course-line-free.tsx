import type { JSX } from "react";
import type { CanvasFreeSection, CanvasLessonEntry } from "@shared/canvas-doc.js";
import {
  courseLineStrings,
  type CourseLine,
  type CourseLineFree,
} from "../../core/canvas/course-line.js";
import { CourseAssignMenu } from "./canvas-assign-menu.js";
import { CourseSwitchMenu } from "./canvas-course-menu.js";

export function CourseLineFreeRow({
  line,
  free,
  info,
  writing,
  learningKey,
  lessons,
  canvasId,
  onSelectCourse,
  onSelectLesson,
  onStopLesson,
  onAssign,
  onSkip,
}: {
  line: CourseLine;
  free: CanvasFreeSection;
  info: CourseLineFree;
  writing: boolean;
  learningKey: string | null;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  canvasId?: string | undefined;
  onSelectCourse: (courseSlug: string) => void;
  onSelectLesson: (courseSlug: string, lessonId: string) => void;
  onStopLesson?: (() => void) | undefined;
  onAssign?: ((course: string, lesson: string) => void) | undefined;
  onSkip?: (() => void) | undefined;
}): JSX.Element {
  return (
    <div className="bear-course-line" role="group" aria-label={courseLineStrings.label}>
      <p className="bear-course-line-text">
        <span className="bear-course-line-label">{courseLineStrings.learning}</span>
        {" "}
        <span className="bear-course-line-main">
          <span className="bear-course-line-topic">{free.label}</span>
        </span>
        {" "}
        <span className="bear-course-line-date">
          {`${courseLineStrings.dot} ${courseLineStrings.notInLesson}`}
        </span>
        {writing ? (
          <>
            {" "}
            <span className="bear-course-line-date">
              {`${courseLineStrings.dot} ${courseLineStrings.writingCount(info.cards + 1)}`}
            </span>
          </>
        ) : info.cards > 0 ? (
          <>
            {" "}
            <span className="bear-course-line-date">
              {`${courseLineStrings.dot} ${courseLineStrings.cardCount(info.cards)}`}
            </span>
          </>
        ) : null}
      </p>
      <div className="bear-course-line-actions">
        <CourseSwitchMenu
          line={line}
          onSelectCourse={onSelectCourse}
          onSelectLesson={onSelectLesson}
        />
        {writing && (
          <button type="button" className="bear-btn bear-btn-secondary" onClick={onStopLesson}>
            {courseLineStrings.stop}
          </button>
        )}
        <CourseAssignMenu
          canvasId={canvasId ?? ""}
          free={free}
          primary={info.done}
          learningKey={learningKey}
          lessons={lessons}
          onAssign={onAssign ?? (() => undefined)}
          onSkip={onSkip ?? (() => undefined)}
          disabled={onAssign === undefined || onSkip === undefined}
        />
      </div>
    </div>
  );
}
