import type { JSX } from "react";
import {
  courseLineStrings,
  type CourseLineFinished,
} from "../../core/canvas/course-line.js";

export function CourseLineFinishedPart({
  finished,
}: {
  finished: CourseLineFinished;
}): JSX.Element {
  const failure =
    finished.phase === "failed" || finished.phase === "undoing" ? finished.error : null;
  const failureText =
    failure === null || failure === ""
      ? null
      : `${courseLineStrings.finishFailedPrefix}${failure}`;
  return (
    <span className="bear-course-line-finished">
      <span className="bear-course-line-finished-mark" data-mark="done">
        {courseLineStrings.markDone}
      </span>
      {" "}
      <span className="bear-course-line-finished-id">{finished.id}</span>
      {" "}
      <span className="bear-course-line-finished-label">{courseLineStrings.finish}</span>
      {finished.phase === "writing" && (
        <>
          {" "}
          <span className="bear-course-line-finished-note" aria-live="polite">
            {`${courseLineStrings.dot} ${courseLineStrings.finishWriting}`}
          </span>
        </>
      )}
      {failureText !== null && (
        <>
          {" "}
          <span className="bear-course-line-finished-reason" title={failureText}>
            <b>{`${courseLineStrings.dot} ${failureText}`}</b>
          </span>
        </>
      )}
    </span>
  );
}
