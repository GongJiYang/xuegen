import type { RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasNote } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { randomNoteId } from "../../core/canvas/doc-view.js";
import { useCanvasDoubleClick } from "./canvas-double-click.js";
import { useCanvasPageFocusCard } from "./canvas-page-focus.js";

export function useCanvasPageCardClicks({
  doc,
  sizes,
  live,
  viewportRef,
  far,
  notes,
  dispatch,
  onNewNote,
  viewOnly = false,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  far: boolean;
  notes: readonly CanvasNote[];
  dispatch: (action: CanvasAction) => void;
  onNewNote: (id: string) => void;
  viewOnly?: boolean | undefined;
}): { focusCard: (id: string) => void } {
  const { focusCard, onCardDoubleClick } = useCanvasPageFocusCard({
    doc,
    sizes,
    live,
    viewportRef,
    far,
    viewOnly,
  });
  useCanvasDoubleClick({
    viewportRef,
    getView: live.get,
    notes,
    dispatch,
    onNewNote,
    nextNoteId: randomNoteId,
    skipBlank: far,
    viewOnly,
    onCardDoubleClick,
  });
  return { focusCard };
}
