import { useCallback, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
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
  removeNode: (id: string) => void;
  onNewNote: (id: string) => void;
  saveTitle: (next: string) => void;
} {
  const [editedTitle, setEditedTitle] = useState<{ base: string; value: string } | null>(null);
  const title = editedTitle !== null && editedTitle.base === doc.xuegen.title ? editedTitle.value : doc.xuegen.title;

  const dispatch = useCallback(
    (action: CanvasAction): void => {
      const patch = actionToPatch(doc, action, sizeExtra(action, sizes));
      if (patch === null) return;
      apply(patch);
    },
    [doc, sizes, apply],
  );

  const onNewNote = useCallback(
    (id: string): void => {
      setSelected(id);
      setFocusTextarea(id);
    },
    [setSelected, setFocusTextarea],
  );

  const removeNode = useCallback(
    (id: string): void => {
      const patch = restorePatch(doc, id);
      const kind = doc.nodes.find((item) => item.id === id)?.xuegen.kind;
      const isNote = kind === "note";
      const isMaterial = kind === "material";
      dispatch({ type: "remove", id });
      showToast(
        isMaterial ? canvasStrings.materialRemoved : isNote ? canvasStrings.deletedNote : canvasStrings.deletedNode,
        () => {
          apply(patch);
          clearToast();
        },
        isMaterial ? canvasStrings.materialUndoLabel : undefined,
      );
    },
    [doc, dispatch, showToast, clearToast, apply],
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

  return { title, dispatch, removeNode, onNewNote, saveTitle };
}
