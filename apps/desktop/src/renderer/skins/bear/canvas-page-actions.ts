import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasDoc, CanvasDocNode, CanvasNodePatch } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { actionToPatch } from "../../core/canvas/doc-view.js";
import { startNoteEdit } from "../../core/canvas/note-edit-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { removeNodePatch, type StepKind } from "../../core/canvas/undo-step.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { undoToastStep } from "./canvas-page-undo.js";
import type { DragMove } from "./canvas-fast-drag.js";

function moveFields(
  node: CanvasDocNode,
  x: number,
  y: number,
  sizes: ReadonlyMap<string, CanvasSize>,
): CanvasNodePatch {
  const fields: CanvasNodePatch = { id: node.id, x, y };
  const pill = node.xuegen.kind === "note" && node.xuegen.shape === "pill";
  const size = pill ? undefined : sizes.get(node.id);
  if (
    size !== undefined &&
    (Math.abs(size.w - node.width) >= 4 || Math.abs(size.h - node.height) >= 4)
  ) {
    fields.width = size.w;
    fields.height = size.h;
  }
  if (
    (node.xuegen.kind === "card" || node.xuegen.kind === "answer" || node.xuegen.kind === "concept") &&
    node.xuegen.moved !== true
  ) {
    fields.xuegen = { moved: true };
  }
  return fields;
}

function sizeExtra(
  doc: CanvasDoc,
  action: CanvasAction,
  sizes: ReadonlyMap<string, CanvasSize>,
): { size?: { w: number; h: number } } {
  if (action.type !== "edit-note" && action.type !== "shape" && action.type !== "color" && action.type !== "move") {
    return {};
  }
  const node = doc.nodes.find((entry) => entry.id === action.id);
  const isPill = node !== undefined && node.xuegen.kind === "note" && node.xuegen.shape === "pill";
  const becomesPill =
    node !== undefined &&
    node.xuegen.kind === "note" &&
    action.type === "shape" &&
    action.shape === "pill";
  if (isPill || becomesPill) return {};
  const size = sizes.get(action.id);
  return size === undefined ? {} : { size: { w: size.w, h: size.h } };
}

function stepKindOf(action: CanvasAction): StepKind {
  switch (action.type) {
    case "add-note":
      return "note";
    case "edit-note":
    case "shape":
    case "unpin":
      return "edit";
    case "color":
      return "color";
    case "move":
      return "move";
    case "remove":
      return "remove";
    case "link":
    case "link-color":
    case "link-label":
    case "unlink":
      return "link";
  }
}

export function useCanvasPageActions({
  canvasId,
  doc,
  applyStep,
  undoStep,
  sizes,
  setSelected,
  showToast,
  clearToast,
  rename,
}: {
  canvasId: string;
  doc: CanvasDoc;
  applyStep: CanvasDocStore["applyStep"];
  undoStep: CanvasDocStore["undoStep"];
  sizes: ReadonlyMap<string, CanvasSize>;
  setSelected: (id: string | null) => void;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
}): {
  title: string;
  dispatch: (action: CanvasAction) => void;
  moveNode: (id: string, to: CanvasPoint) => void;
  moveNodes: (moves: readonly DragMove[]) => void;
  removeNode: (id: string) => void;
  onNewNote: (id: string) => void;
  saveTitle: (next: string) => void;
} {
  const [editedTitle, setEditedTitle] = useState<{ base: string; value: string } | null>(null);
  const title = editedTitle !== null && editedTitle.base === doc.xuegen.title ? editedTitle.value : doc.xuegen.title;
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const applyStepRef = useRef(applyStep);
  const undoStepRef = useRef(undoStep);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    sizesRef.current = sizes;
  }, [sizes]);
  useEffect(() => {
    applyStepRef.current = applyStep;
  }, [applyStep]);
  useEffect(() => {
    undoStepRef.current = undoStep;
  }, [undoStep]);

  const dispatch = useCallback((action: CanvasAction): void => {
    const patch = actionToPatch(docRef.current, action, sizeExtra(docRef.current, action, sizesRef.current));
    if (patch === null) return;
    applyStepRef.current(patch, stepKindOf(action));
  }, []);

  const moveNodes = useCallback((moves: readonly DragMove[]): void => {
    const current = docRef.current;
    const moveById = new Map<string, DragMove>();
    for (const move of moves) {
      if (!moveById.has(move.id)) moveById.set(move.id, move);
    }
    if (moveById.size === 0) return;
    const setNodes: CanvasNodePatch[] = [];
    const raiseNodes: string[] = [];
    for (const node of current.nodes) {
      const move = moveById.get(node.id);
      if (move === undefined) continue;
      if (move.x === node.x && move.y === node.y) continue;
      setNodes.push(moveFields(node, move.x, move.y, sizesRef.current));
      raiseNodes.push(node.id);
    }
    if (setNodes.length === 0) return;
    applyStepRef.current({ setNodes, raiseNodes }, "move");
  }, []);

  const moveNode = useCallback(
    (id: string, to: CanvasPoint): void => {
      moveNodes([{ id, x: Math.round(to.x), y: Math.round(to.y) }]);
    },
    [moveNodes],
  );

  const onNewNote = useCallback(
    (id: string): void => {
      setSelected(id);
      startNoteEdit(id);
    },
    [setSelected],
  );

  const removeNode = useCallback(
    (id: string): void => {
      const current = docRef.current;
      const node = current.nodes.find((item) => item.id === id);
      const stepId = applyStepRef.current(removeNodePatch(current, id), "remove");
      const undo =
        stepId === null
          ? undefined
          : (): void => {
              undoToastStep({
                undoStep: undoStepRef.current,
                stepId,
                showToast,
                clearToast,
              });
            };
      const kind = node?.xuegen.kind;
      if (kind === "fold") {
        showToast(canvasStrings.foldRemoved, undo);
        return;
      }
      if (kind === "concept") {
        showToast(conceptStrings.removedToast, undo);
        return;
      }
      const isNote = kind === "note";
      const isMaterial = kind === "material";
      showToast(
        isMaterial ? canvasStrings.materialRemoved : isNote ? canvasStrings.deletedNote : canvasStrings.deletedNode,
        undo,
        isMaterial ? canvasStrings.materialUndoLabel : undefined,
      );
    },
    [showToast, clearToast],
  );

  const saveTitle = useCallback(
    (next: string): void => {
      const previous = title;
      setEditedTitle({ base: doc.xuegen.title, value: next });
      void rename(canvasId, next).then((ok) => {
        if (!ok) setEditedTitle({ base: doc.xuegen.title, value: previous });
      });
    },
    [canvasId, rename, title, doc.xuegen.title],
  );

  return { title, dispatch, moveNode, moveNodes, removeNode, onNewNote, saveTitle };
}
