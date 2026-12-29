import { useCallback, useContext, type ReactElement } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { CanvasStudyPanel } from "./canvas-study-panel.js";
import { nextFrame } from "./canvas-view-parts.js";
import { StudySlotContext } from "./study-slot.js";

export function useCanvasPageStudy({
  canvasId,
  doc,
  courseOn,
  viewOnly,
  focusLessonCard,
  revealAnswerBlock,
}: {
  canvasId: string;
  doc: CanvasDoc;
  courseOn: boolean;
  viewOnly: boolean;
  focusLessonCard: (nodeId: string) => void;
  revealAnswerBlock: (nodeId: string) => void;
}): ReactElement | null {
  const slot = useContext(StudySlotContext);
  const goToCard = useCallback(
    (cardId: string, revealBlock = false): void => {
      focusLessonCard(cardId);
      if (!revealBlock) return;
      nextFrame(() => revealAnswerBlock(cardId));
    },
    [focusLessonCard, revealAnswerBlock],
  );
  const key = doc.xuegen.learning ?? null;
  const active =
    slot !== null &&
    doc.xuegen.home === true &&
    doc.xuegen.subject !== null &&
    courseOn &&
    !viewOnly &&
    key !== null &&
    key !== "";
  if (!active || key === null) return null;
  return (
    <CanvasStudyPanel
      canvasId={canvasId}
      doc={doc}
      lessonKey={key}
      onGoToCard={goToCard}
    />
  );
}
