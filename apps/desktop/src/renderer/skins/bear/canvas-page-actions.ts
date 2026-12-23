import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { actionToPatch, restorePatch } from "../../core/canvas/doc-view.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";

function sizeExtra(
  action: CanvasAction,
  sizes: ReadonlyMap<string, CanvasSize>,
): { size?: { w: number; h: number } } {
  if (action.type !== "edit-note" && action.type !== "shape" && action.type !== "color" && action.type !== "move") {
    return {};
  }
  const size = sizes.get(action.id);
  return size === undefined ? {} : { size: { w: size.w, h: size.h } };
}

export function useCanvasPageActions({
  canvasId,
  doc,
  apply,
  sizes,
  setSelected,
  setFocusTextarea,
  showToast,
  clearToast,
  rename,
}: {
  canvasId: string;
  doc: CanvasDoc;
  apply: CanvasDocStore["apply"];
  sizes: ReadonlyMap<string, CanvasSize>;
  setSelected: (id: string | null) => void;
  setFocusTextarea: (id: string | null) => void;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
}): {
  title: string;
  dispatch: (action: CanvasAction) => void;
  moveNode: (id: string, to: CanvasPoint) => void;
  removeNode: (id: string) => void;
  onNewNote: (id: string) => void;
  saveTitle: (next: string) => void;
} {
  const [editedTitle, setEditedTitle] = useState<{ base: string; value: string } | null>(null);
  const title = editedTitle !== null && editedTitle.base === doc.xuegen.title ? editedTitle.value : doc.xuegen.title;
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const applyRef = useRef(apply);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  useEffect(() => {
    sizesRef.current = sizes;
  }, [sizes]);
  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);

  const dispatch = useCallback((action: CanvasAction): void => {
    const patch = actionToPatch(docRef.current, action, sizeExtra(action, sizesRef.current));
    if (patch === null) return;
    applyRef.current(patch);
  }, []);

  const moveNode = useCallback((id: string, to: CanvasPoint): void => {
    const action: CanvasAction = { type: "move", id, to };
    const patch = actionToPatch(docRef.current, action, sizeExtra(action, sizesRef.current));
    if (patch === null) return;
    applyRef.current({ ...patch, raiseNodes: [id] });
  }, []);

  const onNewNote = useCallback(
    (id: string): void => {
      setSelected(id);
      setFocusTextarea(id);
    },
    [setSelected, setFocusTextarea],
  );

  const removeNode = useCallback(
    (id: string): void => {
      const current = docRef.current;
      const patch = restorePatch(current, id);
      const kind = current.nodes.find((item) => item.id === id)?.xuegen.kind;
      const isNote = kind === "note";
      const isMaterial = kind === "material";
      dispatch({ type: "remove", id });
      showToast(
        isMaterial ? canvasStrings.materialRemoved : isNote ? canvasStrings.deletedNote : canvasStrings.deletedNode,
        () => {
          applyRef.current(patch);
          clearToast();
        },
        isMaterial ? canvasStrings.materialUndoLabel : undefined,
      );
    },
    [dispatch, showToast, clearToast],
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

  return { title, dispatch, moveNode, removeNode, onNewNote, saveTitle };
}
