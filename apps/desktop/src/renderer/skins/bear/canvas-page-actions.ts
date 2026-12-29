import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { actionToPatch, restorePatch } from "../../core/canvas/doc-view.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { lessonCardOf } from "../../core/canvas/teach-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { isLessonTarget, teachStateFrom, type TeachSectionState, type TeachState } from "@shared/canvas-teach.js";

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

function mergeTeachCard(
  current: TeachSectionState,
  previous: TeachSectionState | undefined,
  id: string,
): TeachSectionState {
  const cards = [...current.cards];
  if (!cards.includes(id)) {
    const position = previous?.cards.indexOf(id) ?? -1;
    const at = position < 0 ? cards.length : Math.min(position, cards.length);
    cards.splice(at, 0, id);
  }
  return {
    ...current,
    cards,
    status: cards.length > 0 && cards.length >= current.plan.length ? "done" : "teaching",
  };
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
    const node = docRef.current.nodes.find((entry) => entry.id === id);
    const marked =
      node !== undefined &&
      (node.xuegen.kind === "card" || node.xuegen.kind === "answer" || node.xuegen.kind === "concept") &&
      node.xuegen.moved !== true
        ? {
            ...patch,
            setNodes: (patch.setNodes ?? []).map((fields, index) =>
              index === 0 ? { ...fields, xuegen: { moved: true } } : fields,
            ),
          }
        : patch;
    applyRef.current({ ...marked, raiseNodes: [id] });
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
      const node = current.nodes.find((item) => item.id === id);
      const lesson = node === undefined ? null : lessonCardOf(node);
      if (node !== undefined && lesson !== null && isLessonTarget(lesson.source.material, lesson.source.section, lesson.source.section)) {
        const key = lesson.source.section;
        const entry = current.xuegen.lessons?.[key];
        if (entry !== undefined) {
          const previousTeach = entry.teach;
          let nextTeach: TeachSectionState | undefined;
          let changed = false;
          if (previousTeach !== undefined) {
            const rest: TeachSectionState = { ...previousTeach };
            delete rest.ready;
            const cards = previousTeach.cards.filter((cardId) => cardId !== id);
            nextTeach = {
              ...rest,
              status: cards.length > 0 && cards.length >= previousTeach.plan.length ? "done" : "teaching",
              cards,
            };
            changed = JSON.stringify(previousTeach) !== JSON.stringify(nextTeach);
          }
          const removePatch = {
            removeNodes: [id],
            ...(changed && nextTeach !== undefined
              ? { lessons: { [key]: { ...entry, teach: nextTeach } } }
              : {}),
          };
          const restore = restorePatch(current, id);
          applyRef.current(removePatch);
          showToast(canvasStrings.deletedNode, () => {
            const latestEntry = docRef.current.xuegen.lessons?.[key];
            const latestTeach = latestEntry?.teach ?? previousTeach;
            const nextEntry =
              latestEntry === undefined || latestTeach === undefined
                ? undefined
                : { ...latestEntry, teach: mergeTeachCard(latestTeach, previousTeach, id) };
            applyRef.current({
              ...restore,
              ...(nextEntry === undefined
                ? changed && previousTeach !== undefined && entry !== undefined
                  ? { lessons: { [key]: { ...entry, teach: previousTeach } } }
                  : {}
                : { lessons: { [key]: nextEntry } }),
            });
            clearToast();
          });
          return;
        }
      }
      const material =
        lesson === null
          ? undefined
          : current.nodes.find((item) => item.id === lesson.source.material);
      if (node !== undefined && lesson !== null && material !== undefined) {
        const previousTeach = teachStateFrom(material.xuegen.teach);
        const nextTeach: TeachState = { ...previousTeach };
        const state = previousTeach[lesson.source.section];
        if (state !== undefined) {
          const rest: TeachSectionState = { ...state };
          delete rest.ready;
          const cards = state.cards.filter((cardId) => cardId !== id);
          const nextState: TeachSectionState = {
            ...rest,
            status: cards.length > 0 && cards.length >= state.plan.length ? "done" : "teaching",
            cards,
          };
          nextTeach[lesson.source.section] = nextState;
        }
        const changed = JSON.stringify(previousTeach) !== JSON.stringify(nextTeach);
        const removePatch = {
          removeNodes: [id],
          ...(changed ? { setNodes: [{ id: material.id, xuegen: { teach: nextTeach } }] } : {}),
        };
        const restore = restorePatch(current, id);
        applyRef.current(removePatch);
        showToast(canvasStrings.deletedNode, () => {
          const latestMaterial = docRef.current.nodes.find((item) => item.id === material.id);
          const latestTeach =
            latestMaterial === undefined
              ? previousTeach
              : teachStateFrom(latestMaterial.xuegen.teach);
          const latestState = latestTeach[lesson.source.section];
          const nextState =
            latestState === undefined
              ? state === undefined
                ? undefined
                : mergeTeachCard(state, state, id)
              : mergeTeachCard(latestState, state, id);
          const nextTeach =
            nextState === undefined ? latestTeach : { ...latestTeach, [lesson.source.section]: nextState };
          applyRef.current({
            ...restore,
            ...(changed || latestMaterial !== undefined
              ? { setNodes: [{ id: material.id, xuegen: { teach: nextTeach } }] }
              : {}),
          });
          clearToast();
        });
        return;
      }
      const patch = restorePatch(current, id);
      const kind = node?.xuegen.kind;
      if (kind === "fold") {
        dispatch({ type: "remove", id });
        showToast(canvasStrings.foldRemoved, () => {
          applyRef.current(patch);
          clearToast();
        });
        return;
      }
      if (kind === "concept") {
        dispatch({ type: "remove", id });
        showToast(conceptStrings.removedToast, () => {
          applyRef.current(patch);
          clearToast();
        });
        return;
      }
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
