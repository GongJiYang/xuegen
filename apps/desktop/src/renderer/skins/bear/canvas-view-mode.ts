import { useCallback, useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import { toggleViewMode, useViewMode, useViewModeShortcut } from "../../core/canvas/view-mode.js";

export function useLessonViewMode({
  hasCanvas,
  setSelected,
  setSelectedLink,
  closeOutline,
  elementRef,
}: {
  hasCanvas: boolean;
  setSelected: Dispatch<SetStateAction<string | null>>;
  setSelectedLink: Dispatch<SetStateAction<string | null>>;
  closeOutline: () => void;
  elementRef: RefObject<HTMLElement | null>;
}): { viewOnly: boolean; toggleView: () => void } {
  const viewOnly = useViewMode("lesson");
  const toggleView = useCallback((): void => toggleViewMode("lesson"), []);
  useViewModeShortcut("lesson", hasCanvas, elementRef);
  useEffect(() => {
    if (!viewOnly) return;
    setSelected(null);
    setSelectedLink(null);
    closeOutline();
  }, [viewOnly, setSelected, setSelectedLink, closeOutline]);
  return { viewOnly, toggleView };
}
