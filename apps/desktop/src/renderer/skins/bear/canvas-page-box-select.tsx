import { useEffect, useRef, type JSX, type RefObject } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import {
  useCanvasBoxSelectEvents,
  type BoxSelectLatest,
  type BoxSelectToast,
} from "./canvas-page-box-select-events.js";
import { useCanvasBoxCursor, useCanvasBoxPanHint } from "./canvas-page-box-select-hints.js";

export interface CanvasPageBoxSelectProps {
  canvasId: string;
  setup: {
    nodes: readonly CanvasPageNode[];
    viewportRef: RefObject<HTMLDivElement | null>;
    selectedIds: readonly string[];
    setSelectedIds: (ids: readonly string[]) => void;
    live: LiveView;
    toast: BoxSelectToast | null;
    showToast: (
      message: string,
      undo?: (() => void) | undefined,
      undoLabel?: string | undefined,
    ) => void;
  };
  viewOnly: boolean;
}

export function CanvasPageBoxSelect({
  canvasId,
  setup,
  viewOnly,
}: CanvasPageBoxSelectProps): JSX.Element | null {
  const { nodes, viewportRef, selectedIds, setSelectedIds, live, toast, showToast } = setup;
  const latestRef = useRef<BoxSelectLatest>({
    nodes,
    selectedIds,
    setSelectedIds,
    live,
    toast,
    showToast,
    viewOnly,
  });
  useEffect(() => {
    latestRef.current = {
      nodes,
      selectedIds,
      setSelectedIds,
      live,
      toast,
      showToast,
      viewOnly,
    };
  });
  useCanvasBoxSelectEvents({ canvasId, viewportRef, latestRef, viewOnly });
  useCanvasBoxPanHint({ viewportRef, latestRef });
  useCanvasBoxCursor({ viewportRef, viewOnly });
  return null;
}
