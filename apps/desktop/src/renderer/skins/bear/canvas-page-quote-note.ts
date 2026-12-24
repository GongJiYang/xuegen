import { useCallback, useEffect, useRef } from "react";
import { CANVAS_TEXT_LIMIT, type CanvasDoc, type CanvasDocNode, type CanvasNodePatch, type CanvasPatch } from "@shared/canvas-doc.js";
import { placeAnswerCard, type AnswerPlacementMove } from "@shared/canvas-answer-placement.js";
import { clip } from "@shared/clip.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { randomEdgeId, randomNoteId } from "../../core/canvas/doc-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";

function movePatch(moves: readonly AnswerPlacementMove[]): CanvasNodePatch[] {
  return moves.map((move) => ({
    id: move.id,
    ...(move.x === undefined ? {} : { x: move.x }),
    ...(move.y === undefined ? {} : { y: move.y }),
  }));
}

export function useCanvasPageQuoteNote({
  doc,
  apply,
  markMoving,
  showToast,
  clearToast,
  setSelected,
  setFocusTextarea,
}: {
  doc: CanvasDoc;
  apply: CanvasDocStore["apply"];
  markMoving: (ids: readonly string[]) => void;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  setSelected: (id: string | null) => void;
  setFocusTextarea: (id: string | null) => void;
}): (text: string, nodeId: string) => void {
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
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
      apply(patch);
      setSelected(noteId);
      setFocusTextarea(noteId);
      const originals = placement.moves.flatMap((move) => {
        const node = doc.nodes.find((entry) => entry.id === move.id);
        if (node === undefined) return [];
        return [{ id: move.id, from: { x: node.x, y: node.y }, to: { x: move.x ?? node.x, y: move.y ?? node.y } }];
      });
      showToast(canvasStrings.noteAdded, () => {
        const current = docRef.current;
        const restore = originals.flatMap((entry) => {
          const node = current.nodes.find((item) => item.id === entry.id);
          if (node === undefined) return [];
          if (node.x !== entry.to.x || node.y !== entry.to.y) return [];
          return [{ id: entry.id, x: entry.from.x, y: entry.from.y }];
        });
        const next: CanvasPatch = {
          removeNodes: [noteId],
          ...(restore.length === 0 ? {} : { setNodes: restore }),
        };
        markMoving(restore.map((entry) => entry.id));
        apply(next);
        clearToast();
      });
    },
    [doc, apply, markMoving, showToast, clearToast, setSelected, setFocusTextarea],
  );
}
