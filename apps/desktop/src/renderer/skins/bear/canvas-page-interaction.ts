import {
  useCallback,
  useEffect,
  useRef,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useCanvasPageSelection } from "./canvas-page-selection.js";
import type { CanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPointer, type CanvasPointer } from "./canvas-view-drag.js";

const EMPTY_STACK = { panes: [] as readonly unknown[], close: (_index: number): void => undefined };

export interface CanvasPageInteraction {
  pointer: CanvasPointer;
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onFocus: (event: ReactFocusEvent<HTMLDivElement>) => void;
  onEditNote: (id: string, text: string) => void;
  expandStackTop: (topId: string) => void;
}

export function useCanvasPageInteraction({
  live,
  positions,
  dispatch,
  selected,
  setSelected,
  applyPatch,
  moveNode,
  stackActions,
}: {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
  applyPatch: CanvasDocStore["apply"];
  moveNode: (id: string, to: CanvasPoint) => void;
  stackActions: CanvasPageStackActions;
}): CanvasPageInteraction {
  const stackActionsRef = useRef(stackActions);
  useEffect(() => {
    stackActionsRef.current = stackActions;
  }, [stackActions]);
  const expandStackTop = useCallback((topId: string): void => {
    const current = stackActionsRef.current;
    const stack = current.stacks.find((entry) => entry.top === topId);
    if (stack !== undefined) current.expandStack(stack);
  }, []);
  const raiseNode = useCallback(
    (id: string): void => {
      applyPatch({ raiseNodes: [id] });
    },
    [applyPatch],
  );
  const selectNode = useCallback(
    (id: string | null): void => {
      setSelected(id);
      if (id !== null) raiseNode(id);
    },
    [setSelected, raiseNode],
  );
  const onEditNote = useCallback(
    (id: string, text: string): void => {
      dispatch({ type: "edit-note", id, text });
    },
    [dispatch],
  );
  const handleNodeDown = useCallback(
    (id: string): void => {
      setSelected(id);
    },
    [setSelected],
  );
  const handleNodeClick = useCallback(
    (id: string): void => {
      selectNode(id);
    },
    [selectNode],
  );
  const handleNodeDrop = useCallback(
    (id: string, to: CanvasPoint): void => {
      moveNode(id, to);
    },
    [moveNode],
  );
  const pointer = useCanvasPointer({
    live,
    positions,
    dispatch,
    stack: EMPTY_STACK,
    selected,
    setSelected,
    onNodeDown: handleNodeDown,
    onNodeClick: handleNodeClick,
    onNodeDrop: handleNodeDrop,
    directPanning: true,
    fastDrag: true,
  });
  const { onSlotClick, onFocus } = useCanvasPageSelection(selectNode);
  return { pointer, onSlotClick, onFocus, onEditNote, expandStackTop };
}
