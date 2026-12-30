import type { JSX, ReactNode } from "react";
import type { CanvasFromCourseResult } from "@shared/canvas-course.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { useCourseCanvas } from "../../core/canvas/use-course-canvas.js";
import { todayKey } from "../../core/today.js";

export function SubjectCanvasAction({
  subjectId,
  onOpenCanvas,
  onCanvasPlaced,
  openLink = null,
}: {
  subjectId: string;
  onOpenCanvas?: ((id: string) => void) | undefined;
  onCanvasPlaced?: ((result: CanvasFromCourseResult) => void) | undefined;
  openLink?: ReactNode;
}): JSX.Element | null {
  const today = todayKey();
  const onPlaced =
    onCanvasPlaced ??
    (onOpenCanvas === undefined
      ? undefined
      : (result: CanvasFromCourseResult): void => {
          onOpenCanvas(result.canvasId);
        });
  const { preview, placing, error, place } = useCourseCanvas({
    subject: subjectId,
    today,
    onPlaced,
  });
  if (preview === null || preview.total === 0) return <>{openLink}</>;
  const errorLine =
    error === null ? null : (
      <p className="bear-mat-error bear-sp-canvas-error" role="status">
        {error}
      </p>
    );
  if (preview.canvasId === null) {
    return (
      <div className="bear-sp-canvas">
        {openLink}
        <button
          type="button"
          className="bear-btn bear-btn-secondary"
          title={conceptStrings.placeHint(preview.total)}
          disabled={placing}
          onClick={place}
        >
          {placing ? conceptStrings.placing : conceptStrings.placeOnCanvas}
        </button>
        {errorLine}
      </div>
    );
  }
  const canvasId = preview.canvasId;
  return (
    <div className="bear-sp-canvas">
      <button
        type="button"
        className="bear-btn bear-btn-secondary"
        disabled={placing}
        onClick={() => onOpenCanvas?.(canvasId)}
      >
        {conceptStrings.openCanvas}
      </button>
      {preview.missing > 0 && (
        <button type="button" className="bear-link" disabled={placing} onClick={place}>
          {placing ? conceptStrings.placing : conceptStrings.supplement(preview.missing)}
        </button>
      )}
      {errorLine}
    </div>
  );
}
