import { useCallback, useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import { toggleViewMode, useViewMode, useViewModeShortcut } from "../../core/canvas/view-mode.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { useCanvasEndBarOffset } from "./canvas-view-end-bar-offset.js";

export function useLessonViewMode({
  hasCanvas,
  setSelected,
  setSelectedLink,
  closeOutline,
  elementRef,
  hasEnding,
  live,
}: {
  hasCanvas: boolean;
  setSelected: Dispatch<SetStateAction<string | null>>;
  setSelectedLink: Dispatch<SetStateAction<string | null>>;
  closeOutline: () => void;
  elementRef: RefObject<HTMLElement | null>;
  hasEnding: boolean;
  live: LiveView;
}): { viewOnly: boolean; toggleView: () => void } {
  const viewOnly = useViewMode("lesson");
  const toggleView = useCallback((): void => toggleViewMode("lesson"), []);
  useViewModeShortcut("lesson", hasCanvas, elementRef);
  useCanvasEndBarOffset({ viewportRef: elementRef, hasEndBar: hasEnding && !viewOnly, live });
  useEffect(() => {
    if (!viewOnly) return;
    setSelected(null);
    setSelectedLink(null);
    closeOutline();
  }, [viewOnly, setSelected, setSelectedLink, closeOutline]);
  return { viewOnly, toggleView };
}
