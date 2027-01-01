import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { expandFoldForNodePatch, foldedDoc, isFoldNode } from "@shared/canvas-fold.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import { canvasPageVisibleInsets, focusCardAt } from "../../core/lesson-canvas/viewport.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useLearning } from "../../core/settings/learning-context.js";
import { learningValue, normalizeLearning } from "@shared/learning-flow/settings.js";
import { useCanvasSelection } from "./canvas-link-drag.js";
import { useCanvasPageMaterial } from "./canvas-page-material.js";
import { useCanvasPageActions } from "./canvas-page-actions.js";
import { useCanvasPageToast } from "./canvas-page-parts.js";
import { useCanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPageUndo } from "./canvas-page-undo.js";
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useVaultReload } from "../../core/board/reload-registry.js";
import { invalidateFoldRecords } from "../../core/canvas/use-fold-record.js";
import { createFinishDeps } from "../../core/canvas/finish-deps.js";
import { checkFinish, retryFinish } from "../../core/canvas/finish-store.js";
import { useCanvasPageViewport } from "./canvas-page-viewport.js";
import { useCanvasPageTeach } from "./canvas-page-teach.js";
import { useCanvasPageReviews } from "./canvas-page-reviews.js";
import { useCanvasPageModel } from "./canvas-page-model.js";
import { useCanvasPageLearning } from "./canvas-page-learning.js";
import { useCanvasPageLesson } from "./canvas-page-lesson.js";
import { useCanvasPageFinish } from "./canvas-page-finish.js";
import { pageLayoutSizes, useCanvasPageCardHeight, useCanvasPageLayoutDoc } from "./canvas-page-height.js";
import { useCanvasSizing } from "./canvas-view-hooks.js";
import { viewportSize } from "./canvas-view-parts.js";
import { foldCardInfosOf, visibleFoldIdsOf, type FoldBinding } from "../../core/canvas/fold-view.js";

export function useCanvasPageCanvasSetup({
  canvasId,
  doc,
  store,
  rename,
  fitAllRequest,
  viewOnly,
  onStudyCourse,
  agentReady,
  onMakeCards,
  onCanvasChanged,
}: {
  canvasId: string;
  doc: CanvasDoc;
  store: CanvasDocStore;
  rename: (id: string, title: string) => Promise<boolean>;
  fitAllRequest?: { id: string; nonce: number } | null | undefined;
  viewOnly: boolean;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  onCanvasChanged?: (() => void) | undefined;
}) {
  const { live, displayView, storedView, viewportRef, attachViewport, attachWorld, setView } =
    useCanvasPageLive(canvasId);
  const far = displayView.scale <= 0.4;
  const [everFar, setEverFar] = useState(far);
  if (far && !everFar) setEverFar(true);
  useVaultReload(invalidateFoldRecords, "all");
  const folded = useMemo(() => foldedDoc(doc), [doc]);
  const foldInfos = useMemo(() => foldCardInfosOf(doc), [doc]);
  const { sizes: measuredSizes, paragraphTops, measure } = useCanvasSizing();
  const sizes = useMemo(
    () => pageLayoutSizes(far || everFar, measuredSizes, folded.nodes),
    [far, everFar, measuredSizes, folded.nodes],
  );
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  useEffect(() => {
    if (!viewOnly) return;
    setSelected(null);
    setSelectedLink(null);
  }, [viewOnly, setSelected, setSelectedLink]);
  const { toast, showToast, clearToast } = useCanvasPageToast();
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);
  const [askBoxHeight, setAskBoxHeight] = useState(0);
  const visibleInsets = useMemo(() => canvasPageVisibleInsets(askBoxHeight), [askBoxHeight]);
  const learningSettings = useLearning();
  const ahead = learningValue(normalizeLearning(learningSettings), "ahead");

  const layoutDoc = useCanvasPageLayoutDoc(folded, measuredSizes, far);
  const { nodes, edges, links, state, positions } = useCanvasPageModel(layoutDoc);

  const { zoomBy, resetZoom, fitAllNodes } = useCanvasPageViewport({
    nodes,
    positions,
    sizes,
    viewportRef,
    storedView,
    setView,
    live,
    fitRequest: fitAllRequest?.id === canvasId ? fitAllRequest.nonce : null,
  });
  const reload = store.reload;
  const apply = store.apply;
  const applyStep = store.applyStep;
  const undoStep = store.undoStep;
  const redoStep = store.redoStep;
  const latestRef = useRef({ doc, sizes, far, apply, live, setView, setSelected });
  useEffect(() => {
    latestRef.current = { doc, sizes, far, apply, live, setView, setSelected };
  }, [doc, sizes, far, apply, live, setView, setSelected]);
  const revealNode = useCallback(
    (nodeId: string): boolean => {
      const latest = latestRef.current;
      const node = latest.doc.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return false;
      const expand = expandFoldForNodePatch(latest.doc, nodeId);
      if (expand !== null) latest.apply(expand);
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w > 0 && viewport.h > 0) {
        const size = latest.sizes.get(nodeId);
        const rect = { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height };
        const current = latest.live.get();
        if (latest.far) {
          latest.live.animateTo(focusCardAt(rect, viewport, 1));
        } else {
          const next = focusCardAt(rect, viewport, current.scale);
          if (next !== current) latest.setView(next);
        }
      }
      latest.setSelected(nodeId);
      return true;
    },
    [viewportRef],
  );
  const placementObstacles = useMemo(
    () => doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height })),
    [doc],
  );
  const material = useCanvasPageMaterial({
    canvasId,
    viewportRef,
    getView: live.get,
    setView,
    reload,
    showToast,
    obstacles: placementObstacles,
    visibleInsets,
    viewOnly,
  });

  const learning = useCanvasPageLearning({
    canvasId,
    doc,
    folded,
    sizes,
    displayView,
    viewportRef,
    far,
    visibleInsets,
    revealNode,
  });
  const foldVisibleIds = useMemo(
    () => visibleFoldIdsOf(folded.nodes, sizes, displayView, learning.viewport, visibleInsets),
    [folded, sizes, displayView, learning.viewport, visibleInsets],
  );
  const reviews = useCanvasPageReviews({
    canvasId,
    doc,
    learningSettings,
    apply: store.apply,
    reload,
    showToast,
    clearToast,
  });
  const teach = useCanvasPageTeach({
    canvasId,
    doc,
    sizes,
    live,
    viewportRef,
    setView,
    reload,
    ahead,
    showToast,
    apply,
    recordLearned: learning.recordLearned,
    displayView,
    visibleInsets,
    far,
    onNextReleased: reviews.noteNextReleased,
  });
  const lesson = useCanvasPageLesson({
    canvasId,
    doc,
    reload,
    showToast,
    onStudyCourse,
    onCanvasChanged,
    startSection: teach.startLessonSection,
    focusCard: teach.focusLessonCard,
  });
  const finish = useCanvasPageFinish({
    canvasId,
    doc,
    onStopLesson: lesson.onStopLesson,
    showToast,
    getView: live.get,
    revealNode,
  });
  const foldDeps = useMemo(() => createFinishDeps(showToast, canvasId), [showToast, canvasId]);
  const retryFold = useCallback(
    (key: string): Promise<void> => retryFinish(canvasId, key, foldDeps),
    [canvasId, foldDeps],
  );
  const checkFold = useCallback(
    (key: string): void => {
      void checkFinish(canvasId, key, foldDeps);
    },
    [canvasId, foldDeps],
  );
  useCanvasPageCardHeight({ doc: folded, sizes, apply, far });

  const { title, dispatch, moveNode, removeNode, onNewNote, saveTitle } = useCanvasPageActions({
    canvasId,
    doc: folded,
    applyStep,
    undoStep,
    sizes,
    setSelected,
    setFocusTextarea,
    showToast,
    clearToast,
    rename,
  });
  const stackActions = useCanvasPageStackActions({
    doc: folded,
    applyStep,
    undoStep,
    sizes,
    showToast,
    clearToast,
    getView: live.get,
    setView,
    viewportRef,
  });
  useCanvasPageUndo({
    canvasId,
    doc,
    viewportRef,
    viewOnly,
    undoStep,
    redoStep,
    markMoving: stackActions.markMoving,
    showToast,
    selected,
    setSelected,
    selectedLink,
    setSelectedLink,
  });

  const toggleFold = useCallback(
    (id: string, open: boolean): void => {
      const latest = latestRef.current;
      const node = latest.doc.nodes.find((entry) => entry.id === id);
      if (node === undefined || !isFoldNode(node)) return;
      if (open) {
        const first = lessonContentOf(latest.doc, node.xuegen.lesson).cards[0]?.nodeId;
        if (first !== undefined) {
          revealNode(first);
          return;
        }
        latest.apply({ setNodes: [{ id, xuegen: { open: true } }] });
        revealNode(id);
        return;
      }
      latest.apply({ setNodes: [{ id, xuegen: { open: false } }] });
      revealNode(id);
    },
    [revealNode],
  );

  const subject = doc.xuegen.subject;
  const fold = useMemo<FoldBinding>(
    () => ({
      foldInfos,
      onToggleFold: toggleFold,
      visibleIds: foldVisibleIds,
      onRetryFold: retryFold,
      onCheckFold: checkFold,
      onNotify: showToast,
      onMakeCards: subject === null ? undefined : onMakeCards,
      agentReady,
    }),
    [foldInfos, toggleFold, foldVisibleIds, retryFold, checkFold, showToast, subject, onMakeCards, agentReady],
  );

  return {
    live, displayView, viewportRef, attachViewport, attachWorld, setView,
    far, sizes, paragraphTops, measure,
    selected, setSelected, selectedLink, setSelectedLink,
    toast, showToast, clearToast,
    focusTextarea, setFocusTextarea, setAskBoxHeight,
    visibleInsets, nodes, edges, links, state, positions, reload,
    zoomBy, resetZoom, fitAllNodes, material, learning, teach, lesson, finish,
    title, dispatch, moveNode, removeNode, onNewNote, saveTitle, stackActions,
    fold, revealNode,
  };
}
