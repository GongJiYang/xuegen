import { useEffect, type RefObject } from "react";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { makeCanvasNote } from "../../core/lesson-canvas/new-note.js";
import { toWorld, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import { isInteractiveTarget } from "./canvas-events.js";

const BLOCKED = [
  ".bear-node",
  ".bear-canvas-float",
  ".bear-canvas-multi",
  ".bear-canvas-outline",
  ".bear-canvas-tools",
  ".bear-canvas-page-title",
  ".bear-canvas-toast",
  ".bear-canvas-error",
  ".bear-canvas-ask",
  ".bear-canvas-back",
  ".bear-canvas-sel-float",
  ".bear-answer-skeleton",
  ".bear-article-stack",
  "input",
  "textarea",
  "button",
  "a",
].join(", ");

export function useCanvasDoubleClick({
  viewportRef,
  getView,
  notes,
  dispatch,
  onNewNote,
  nextNoteId,
  makeNoteId,
  skipBlank = false,
  viewOnly = false,
  onCardDoubleClick,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  getView: () => CanvasView;
  notes: readonly CanvasNote[];
  dispatch: (action: CanvasAction) => void;
  onNewNote: (id: string) => void;
  nextNoteId?: () => string;
  makeNoteId?: () => string;
  skipBlank?: boolean;
  viewOnly?: boolean | undefined;
  onCardDoubleClick?: (id: string, target: Element) => boolean;
}): void {
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const onDoubleClick = (event: MouseEvent): void => {
      if (event.shiftKey) return;
      const target = event.target;
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (isInteractiveTarget(target)) return;
      const nodeElement = target.closest<HTMLElement>(".bear-node");
      if (nodeElement !== null) {
        const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
        const id = slot?.dataset.nodeSlot;
        if (id !== undefined && onCardDoubleClick?.(id, target) === true) event.preventDefault();
        return;
      }
      if (skipBlank || viewOnly) return;
      if (target.closest(BLOCKED) !== null) return;
      const frame = element.getBoundingClientRect();
      const point = toWorld(getView(), {
        x: event.clientX - frame.left,
        y: event.clientY - frame.top,
      });
      const note = makeCanvasNote({
        notes,
        parent: null,
        paragraph: null,
        quote: null,
        shape: "box",
        ...(nextNoteId !== undefined ? { nextId: nextNoteId } : {}),
        ...(makeNoteId !== undefined ? { makeId: makeNoteId } : {}),
      });
      dispatch({ type: "add-note", note, at: { x: point.x - 100, y: point.y - 20 } });
      onNewNote(note.id);
    };
    element.addEventListener("dblclick", onDoubleClick);
    return () => element.removeEventListener("dblclick", onDoubleClick);
  }, [viewportRef, getView, notes, dispatch, onNewNote, nextNoteId, makeNoteId, skipBlank, viewOnly, onCardDoubleClick]);
}
