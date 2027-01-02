import type { RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useCanvasPageAsk, type CanvasPageAsk } from "./canvas-page-ask.js";
import { useCanvasPageQuoteNote } from "./canvas-page-quote-note.js";
import { useCanvasPageInteraction, type CanvasPageInteraction } from "./canvas-page-interaction.js";
import type { CanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPageLinks, type CanvasPageLinks } from "./canvas-page-links.js";
import { useCanvasPageFind, type CanvasPageFind } from "./canvas-page-find.js";
import { useCanvasPageGradeReload } from "./canvas-page-grade.js";
import type { MaterialAddController } from "./canvas-material-add.js";
import type { DragMove } from "./canvas-fast-drag.js";

export interface CanvasPageAskWiring {
  ask: CanvasPageAsk;
  createNoteFromQuote: (text: string, nodeId: string) => void;
  pointer: CanvasPageInteraction["pointer"];
  onSlotClick: CanvasPageInteraction["onSlotClick"];
  onFocus: CanvasPageInteraction["onFocus"];
  onEditNote: CanvasPageInteraction["onEditNote"];
  expandStackTop: CanvasPageInteraction["expandStackTop"];
  linkView: CanvasPageLinks;
  find: CanvasPageFind;
}

export function useCanvasPageAskWiring({
  canvasId,
  doc,
  sizes,
  live,
  viewportRef,
  setView,
  reload,
  selected,
  selectedIds,
  setSelected,
  setSelectedLink,
  learningId,
  recordLearned,
  displayView,
  visibleInsets,
  store,
  showToast,
  clearToast,
  positions,
  dispatch,
  moveNodes,
  stackActions,
  material,
  revealNode,
  viewOnly = false,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  setView: (view: CanvasView) => void;
  reload: () => Promise<CanvasDoc | null>;
  selected: string | null;
  selectedIds: readonly string[];
  setSelected: (id: string | null) => void;
  setSelectedLink: (id: string | null) => void;
  learningId: string | null;
  recordLearned: (id: string) => void;
  displayView: CanvasView;
  visibleInsets: CanvasInsets;
  store: CanvasDocStore;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  moveNodes: (moves: readonly DragMove[]) => void;
  stackActions: CanvasPageStackActions;
  material: MaterialAddController;
  revealNode: (nodeId: string) => boolean;
  viewOnly?: boolean | undefined;
}): CanvasPageAskWiring {
  const applyPatch = store.apply;
  const applyStep = store.applyStep;
  const undoStep = store.undoStep;
  const find = useCanvasPageFind({
    canvasId,
    doc,
    sizes,
    live,
    viewportRef,
    setView,
    visibleInsets,
    apply: applyPatch,
    placeSourceAt: material.placeSourceAt,
    openDialog: material.openDialog,
    revealNode,
  });
  useCanvasPageGradeReload(reload);
  const ask = useCanvasPageAsk({
    canvasId,
    doc,
    sizes,
    live,
    viewportRef,
    setView,
    reload,
    selected,
    setSelected,
    learningId,
    recordLearned,
    markMoving: stackActions.markMoving,
    displayView,
    visibleInsets,
    onFind: find.startForText,
    revealNode,
  });
  const createNoteFromQuote = useCanvasPageQuoteNote({
    doc,
    applyStep,
    undoStep,
    markMoving: stackActions.markMoving,
    showToast,
    clearToast,
    setSelected,
  });
  const { pointer, onSlotClick, onFocus, onEditNote, expandStackTop } = useCanvasPageInteraction({
    live,
    positions,
    dispatch,
    selected,
    selectedIds,
    setSelected,
    applyPatch,
    moveNodes,
    stackActions,
    viewOnly,
  });
  const linkView = useCanvasPageLinks({
    canvasId,
    doc,
    sizes,
    viewportRef,
    live,
    setView,
    visibleInsets,
    setSelected,
    setSelectedLink,
    apply: applyPatch,
    applyStep,
    undoStep,
    showToast,
    clearToast,
    reload,
    viewOnly,
  });
  return { ask, createNoteFromQuote, pointer, onSlotClick, onFocus, onEditNote, expandStackTop, linkView, find };
}
