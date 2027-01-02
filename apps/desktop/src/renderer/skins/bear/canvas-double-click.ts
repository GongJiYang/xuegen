import { useEffect, useRef, type RefObject } from "react";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import { makeCanvasNote } from "../../core/lesson-canvas/new-note.js";
import { toWorld, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import { isInteractiveTarget } from "./canvas-events.js";

const BLOCKED = [
  ".bear-node",
  ".bear-canvas-float",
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
  const lastDownCardRef = useRef<{ id: string; target: Element } | null>(null);
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const onPointerDown = (event: PointerEvent): void => {
      const downTarget = event.target;
      if (!(downTarget instanceof Element) || !element.contains(downTarget)) return;
      const nodeElement = downTarget.closest<HTMLElement>(".bear-node");
      if (nodeElement === null) {
        lastDownCardRef.current = null;
        return;
      }
      const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      lastDownCardRef.current = id === undefined ? null : { id, target: downTarget };
    };
    const onDoubleClick = (event: MouseEvent): void => {
      const rawTarget = event.target;
      if (!(rawTarget instanceof Element) || !element.contains(rawTarget)) return;
      let target = rawTarget;
      let nodeElement = rawTarget.closest<HTMLElement>(".bear-node");
      const lastDownCard = lastDownCardRef.current;
      if (nodeElement === null && rawTarget === element && lastDownCard !== null) {
        if (lastDownCard.target.isConnected && element.contains(lastDownCard.target)) {
          target = lastDownCard.target;
          nodeElement = target.closest<HTMLElement>(".bear-node");
        }
      }
      if (isInteractiveTarget(target)) return;
      if (nodeElement !== null) {
        const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
        const id = slot?.dataset.nodeSlot ?? (rawTarget === element ? lastDownCard?.id : undefined);
        if (id !== undefined && onCardDoubleClick?.(id, target) === true) event.preventDefault();
        return;
      }
      if (skipBlank || viewOnly) return;
      if (rawTarget.closest(BLOCKED) !== null) return;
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
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("dblclick", onDoubleClick);
    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("dblclick", onDoubleClick);
    };
  }, [viewportRef, getView, notes, dispatch, onNewNote, nextNoteId, makeNoteId, skipBlank, viewOnly, onCardDoubleClick]);
}
