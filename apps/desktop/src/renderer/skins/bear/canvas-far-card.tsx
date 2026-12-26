import type { JSX } from "react";
import { plainMath } from "@shared/math-text.js";

export function CanvasFarCard({
  title,
  summary,
  titleLines,
  titleSmall,
  summaryLines,
  mark,
}: {
  title: string;
  summary: string;
  titleLines: number;
  titleSmall?: boolean | undefined;
  summaryLines: number;
  mark?: string | undefined;
}): JSX.Element {
  return (
    <div className="bear-lesson-far">
      {mark !== undefined && <span className="bear-answer-far-mark">{mark}</span>}
      <div
        className="bear-lesson-far-title"
        data-title={plainMath(title)}
        data-small={titleSmall === true ? "" : undefined}
        style={titleLines > 0 ? { WebkitLineClamp: titleLines } : { display: "none" }}
      />
      <div
        className="bear-lesson-far-summary"
        style={summaryLines > 0 ? { WebkitLineClamp: summaryLines } : { display: "none" }}
      >
        {summary}
      </div>
    </div>
  );
}
