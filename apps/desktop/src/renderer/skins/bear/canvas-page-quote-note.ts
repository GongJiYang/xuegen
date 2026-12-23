import { useCallback } from "react";
import { CANVAS_TEXT_LIMIT, type CanvasDoc, type CanvasDocNode, type CanvasPatch } from "@shared/canvas-doc.js";
import { placeAnswerCard } from "@shared/canvas-answer-placement.js";
import { clip } from "@shared/clip.js";
import { randomEdgeId, randomNoteId } from "../../core/canvas/doc-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";

export function useCanvasPageQuoteNote({
  doc,
  apply,
  markMoving,
  setSelected,
  setFocusTextarea,
}: {
  doc: CanvasDoc;
  apply: CanvasDocStore["apply"];
  markMoving: (ids: readonly string[]) => void;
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
          : { setNodes: placement.moves.map((move) => ({ id: move.id, x: move.x })) }),
      };
      if (placement.moves.length > 0) markMoving(placement.moves.map((move) => move.id));
      apply(patch);
      setSelected(noteId);
      setFocusTextarea(noteId);
    },
    [doc, apply, markMoving, setSelected, setFocusTextarea],
  );
}
