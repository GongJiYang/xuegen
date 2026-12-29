import type { JSX } from "react";
import {
  courseLineStrings,
  type CourseLine,
} from "../../core/canvas/course-line.js";
import { InlineText } from "./inline-text.js";

export function LessonLineContent({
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
