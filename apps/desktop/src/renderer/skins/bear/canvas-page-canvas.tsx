import { useMemo, useState, type JSX } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { CANVAS_PAGE_SCALE_MIN, canvasPageVisibleInsets } from "../../core/lesson-canvas/viewport.js";
import { randomEdgeId } from "../../core/canvas/doc-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useLearning } from "../../core/settings/learning-context.js";
import { learningValue, normalizeLearning } from "@shared/learning-flow/settings.js";
import { useCanvasWarm } from "../../core/lesson-canvas/use-live-view.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasPageWorld } from "./canvas-page-world.js";
import { CanvasPageLayers } from "./canvas-page-layers.js";
import { useCanvasPageMaterial } from "./canvas-page-material.js";
import { useCanvasPageActions } from "./canvas-page-actions.js";
import { useCanvasPageToast } from "./canvas-page-parts.js";
import { useCanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useCanvasPageViewport } from "./canvas-page-viewport.js";
import { useCanvasPageTeach } from "./canvas-page-teach.js";
import { useCanvasPageCardClicks } from "./canvas-page-clicks.js";
import { useCanvasPageFocusTextarea } from "./canvas-page-focus.js";
import { CanvasPageHud } from "./canvas-page-hud.js";
import { useCanvasPageModel } from "./canvas-page-model.js";
import { useCanvasPageLearning } from "./canvas-page-learning.js";
import { useCanvasPageAskWiring } from "./canvas-page-ask-wiring.js";
import { useCanvasPageAnswerBlock } from "./canvas-page-answer-block.js";

import { pageLayoutSizes, useCanvasPageCardHeight, useCanvasPageLayoutDoc } from "./canvas-page-height.js";
import { useCanvasSizing, useCanvasWheel } from "./canvas-view-hooks.js";

export function CanvasPageCanvas({
  canvasId,
  doc,
  store,
  autoFocusTitle,
  onTitleFocusHandled,
  rename,
}: {
  canvasId: string;
  doc: CanvasDoc;
  store: CanvasDocStore;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
}): JSX.Element {
  const { live, displayView, storedView, viewportRef, attachViewport, attachWorld, setView } =
    useCanvasPageLive(canvasId);
  const far = displayView.scale <= 0.4;
  const [everFar, setEverFar] = useState(far);
  if (far && !everFar) setEverFar(true);
  const { sizes: measuredSizes, paragraphTops, measure } = useCanvasSizing();
  const sizes = useMemo(
    () => pageLayoutSizes(far || everFar, measuredSizes, doc.nodes),
    [far, everFar, measuredSizes, doc.nodes],
  );
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  const { toast, showToast, clearToast } = useCanvasPageToast();
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);
  const [askBoxHeight, setAskBoxHeight] = useState(0);
  const visibleInsets = useMemo(() => canvasPageVisibleInsets(askBoxHeight), [askBoxHeight]);
  const learningSettings = useLearning();
  const ahead = learningValue(normalizeLearning(learningSettings), "ahead");

  const layoutDoc = useCanvasPageLayoutDoc(doc, measuredSizes, far);
  const { nodes, edges, links, state, positions, obstacles } = useCanvasPageModel(layoutDoc);

  const { zoomBy, resetZoom, fitAllNodes } = useCanvasPageViewport({
    nodes,
    positions,
    sizes,
    viewportRef,
    storedView,
    setView,
    live,
  });
  const reload = store.reload;
  const material = useCanvasPageMaterial({
    canvasId,
    viewportRef,
    getView: live.get,
    setView,
    reload,
    showToast,
    obstacles,
    visibleInsets,
  });

  const learning = useCanvasPageLearning({
    canvasId,
    doc,
    sizes,
    displayView,
    viewportRef,
    far,
    setView,
    setSelected,
    visibleInsets,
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
    recordLearned: learning.recordLearned,
    displayView,
    visibleInsets,
  });
  useCanvasPageCardHeight({ doc, sizes, apply: store.apply, far });

  const { title, dispatch, moveNode, removeNode, onNewNote, saveTitle } = useCanvasPageActions({
    canvasId,
    doc,
    apply: store.apply,
    sizes,
    setSelected,
    setFocusTextarea,
    showToast,
    clearToast,
    rename,
  });
  const stackActions = useCanvasPageStackActions({
    doc,
    apply: store.apply,
    sizes,
    showToast,
    clearToast,
    getView: live.get,
    setView,
    viewportRef,
  });

  const { ask, createNoteFromQuote, pointer, onSlotClick, onFocus, onEditNote, expandStackTop, linkView, find } =
    useCanvasPageAskWiring({
      canvasId,
      doc,
      sizes,
      live,
      viewportRef,
      setView,
      reload,
      selected,
      setSelected,
      setSelectedLink,
      learningId: learning.learningId,
      recordLearned: learning.recordLearned,
      displayView,
      visibleInsets,
      applyPatch: store.apply,
      showToast,
      clearToast,
      setFocusTextarea,
      positions,
      dispatch,
      moveNode,
      stackActions,
      material,
    });
  useCanvasWarm(viewportRef, true);
  useCanvasWheel(viewportRef, live, CANVAS_PAGE_SCALE_MIN);
  useCanvasLinkDrag({
    viewportRef,
    live,
    positions,
    sizes,
    links,
    dispatch,
    setSelectedLink: linkView.selectLink,
    nextLinkId: randomEdgeId,
    autoSelectLink: false,
  });
  const { focusCard } = useCanvasPageCardClicks({
    doc,
    sizes,
    live,
    viewportRef,
    far,
    notes: state.notes,
    dispatch,
    onNewNote,
  });

  useCanvasPageFocusTextarea({ focusTextarea, setFocusTextarea, doc, sizes, viewportRef });

  const revealAnswerBlock = useCanvasPageAnswerBlock({
    doc,
    sizes,
    far,
    live,
    viewportRef,
    visibleInsets,
  });

  return (
    <div
      className="bear-canvas"
      data-canvas-mode="page"
      data-far={far ? "" : undefined}
      data-far-tiny={far && displayView.scale <= 0.2 ? "" : undefined}
      ref={attachViewport}
      tabIndex={-1}
      data-drop={material.dragActive ? "" : undefined}
      onPointerDown={pointer.onPointerDown}
      onPointerMove={pointer.onPointerMove}
      onPointerUp={pointer.onPointerUp}
      onKeyDown={pointer.onKeyDown}
      onFocus={onFocus}
      onDragOver={material.onDragOver}
      onDragLeave={material.onDragLeave}
      onDrop={material.onDrop}
    >
      <CanvasPageWorld
        worldRef={attachWorld}
        viewportRef={viewportRef}
        edges={edges}
        pointOf={pointer.pointOf}
        sizes={sizes}
        paragraphTops={paragraphTops}
        selectedLink={selectedLink}
        movingIds={stackActions.movingIds}
        nodes={nodes}
        selected={selected}
        measure={measure}
        onSlotClick={onSlotClick}
        onEditNote={onEditNote}
        onRemoveNode={removeNode}
        find={find}
        openMaterial={material.openMaterial}
        splitMaterial={material.splitMaterial}
        placeholders={material.placeholders}
        dismissPlaceholder={material.dismissPlaceholder}
        stackActions={stackActions}
        findView={{ view: displayView, visibleInsets }}
        far={far}
        onExpandStack={expandStackTop}
        canvasId={canvasId}
        teach={teach}
        ask={ask}
        onRevealBlock={revealAnswerBlock}
        onLearn={learning.recordLearned}
        aiLinks={linkView.aiLinks}
        freshEdges={linkView.freshEdges}
        onSelectLink={linkView.selectLink}
      />
      <CanvasPageHud
        title={title}
        autoFocusTitle={autoFocusTitle}
        onTitleFocusHandled={onTitleFocusHandled}
        onSaveTitle={saveTitle}
        scale={displayView.scale}
        onZoomOut={() => zoomBy(1 / 1.2)}
        onZoomIn={() => zoomBy(1.2)}
        onReset={resetZoom}
        onFitAll={fitAllNodes}
        onTidy={stackActions.tidy}
        tidyDisabled={stackActions.tidyDisabled}
        onFromComputer={material.openFilePicker}
        onFromShelf={() => material.openDialog("shelf")}
        onPasteUrl={() => material.openDialog("url")}
        showEmpty={nodes.length === 0 && material.placeholders.length === 0}
        setFileInput={material.setFileInput}
        onFileInputChange={material.onFileInputChange}
      />
      <CanvasPageLayers
        doc={doc}
        viewportRef={viewportRef}
        selected={selected}
        setSelected={setSelected}
        selectedLink={selectedLink}
        setSelectedLink={linkView.selectLink}
        positions={positions}
        sizes={sizes}
        view={displayView} settledView={live.committed}
        state={state}
        dispatch={dispatch}
        onRemoveNode={removeNode}
        onFocusCard={focusCard}
        onFindNode={find.startForNode}
        linkOrigin={linkView.linkOrigin}
        linkBadge={linkView.linkBadge}
        onRemoveLink={linkView.removeLink}
        onRevealLinkNode={linkView.revealLinkNode}
        visibleInsets={visibleInsets}
        dialog={material.dialog}
        closeDialog={material.closeDialog}
        placePicks={material.placePicks}
        placeUrl={material.placeUrl}
        error={store.error}
        onRetryError={store.retry}
        toast={toast}
        onClearToast={clearToast}
        nextReadyNodeId={teach.nextReadyNodeId}
        onGoNextReady={teach.onGoNextReady}
        answerReadyNodeId={ask.answerReadyNodeId}
        onGoAnswerReady={ask.onGoAnswerReady}
        back={learning.back}
        onBack={learning.onBack}
        onDismissBack={learning.onDismissBack}
        showAsk={nodes.length > 0}
        canvasId={canvasId}
        ask={ask}
        createNoteFromQuote={createNoteFromQuote}
        onAskBoxHeight={far ? undefined : setAskBoxHeight}
      />
    </div>
  );
}
