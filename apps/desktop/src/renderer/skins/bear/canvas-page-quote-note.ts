import { useCallback } from "react";
import { CANVAS_TEXT_LIMIT, type CanvasDoc, type CanvasDocNode, type CanvasNodePatch, type CanvasPatch } from "@shared/canvas-doc.js";
import { placeAnswerCard, type AnswerPlacementMove } from "@shared/canvas-answer-placement.js";
import { clip } from "@shared/clip.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { randomEdgeId, randomNoteId } from "../../core/canvas/doc-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { undoToastStep } from "./canvas-page-undo.js";

function movePatch(moves: readonly AnswerPlacementMove[]): CanvasNodePatch[] {
  return moves.map((move) => ({
    id: move.id,
    ...(move.x === undefined ? {} : { x: move.x }),
    ...(move.y === undefined ? {} : { y: move.y }),
  }));
}

export function useCanvasPageQuoteNote({
  doc,
  applyStep,
  undoStep,
  markMoving,
  showToast,
  clearToast,
  setSelected,
  setFocusTextarea,
}: {
  doc: CanvasDoc;
  applyStep: CanvasDocStore["applyStep"];
  undoStep: CanvasDocStore["undoStep"];
  markMoving: (ids: readonly string[]) => void;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  setSelected: (id: string | null) => void;
  setFocusTextarea: (id: string | null) => void;
}): (text: string, nodeId: string) => void {
  return useCallback(
    (text: string, nodeId: string): void => {
      const placement = placeAnswerCard({ nodes: doc.nodes, askedId: nodeId, height: 80 });
      const noteId = randomNoteId();
      const noteNode: CanvasDocNode = {
        id: noteId,
        type: "text",
        x: placement.x,
        y: placement.y,
        width: placement.width,
        height: 80,
        text: clip(text, CANVAS_TEXT_LIMIT),
        xuegen: { kind: "note", shape: "box" },
      };
      const patch: CanvasPatch = {
        addNodes: [noteNode],
        addEdges: [{ id: randomEdgeId(), fromNode: nodeId, toNode: noteId, xuegen: { by: "flow" } }],
        ...(placement.moves.length === 0
          ? {}
          : { setNodes: movePatch(placement.moves) }),
      };
      if (placement.moves.length > 0) markMoving(placement.moves.map((move) => move.id));
      const stepId = applyStep(patch, "note");
      setSelected(noteId);
      setFocusTextarea(noteId);
      showToast(canvasStrings.noteAdded, () => {
        undoToastStep({
          undoStep,
          stepId,
          showToast,
          clearToast,
          markMoving,
        });
      });
    },
    [doc, applyStep, undoStep, markMoving, showToast, clearToast, setSelected, setFocusTextarea],
  );
}
