import { useMemo, useState, type JSX } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { CANVAS_PAGE_SCALE_MIN } from "../../core/lesson-canvas/viewport.js";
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
import { useCanvasPageInteraction } from "./canvas-page-interaction.js";
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useCanvasPageViewport } from "./canvas-page-viewport.js";
import { useCanvasPageTeach } from "./canvas-page-teach.js";
import { useCanvasPageCardClicks } from "./canvas-page-clicks.js";
import { useCanvasPageFocusTextarea } from "./canvas-page-focus.js";
import { useCanvasPageGradeReload } from "./canvas-page-grade.js";
import { CanvasPageHud } from "./canvas-page-hud.js";
import { useCanvasPageQuoteNote } from "./canvas-page-quote-note.js";
import { useCanvasPageModel } from "./canvas-page-model.js";
import { useCanvasPageLearning } from "./canvas-page-learning.js";
import { useCanvasPageAsk } from "./canvas-page-ask.js";

import { pageLayoutSizes, useCanvasPageCardHeight } from "./canvas-page-height.js";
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
  const farTiny = displayView.scale <= 0.2;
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
  const learningSettings = useLearning();
  const ahead = learningValue(normalizeLearning(learningSettings), "ahead");

  const { nodes, edges, links, state, positions, obstacles } = useCanvasPageModel(doc);

  const { zoomBy, resetZoom, fitAllNodes } = useCanvasPageViewport({
    nodes,
    positions,
    sizes,
    viewportRef,
    storedView,
    setView,
    live,
  });
  const applyPatch = store.apply;

  const reload = store.reload;
  useCanvasPageGradeReload(reload);
  const {
    placeholders,
    dismissPlaceholder,
    dialog,
    openDialog,
    closeDialog,
    setFileInput,
    openFilePicker,
    onFileInputChange,
    dragActive,
    onDragOver,
    onDragLeave,
    onDrop,
    placePicks,
    placeUrl,
    openMaterial,
    splitMaterial,
  } = useCanvasPageMaterial({
    canvasId,
    viewportRef,
    getView: live.get,
    setView,
    reload,
    showToast,
    obstacles,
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
  });
  useCanvasPageCardHeight({ doc, sizes, apply: applyPatch, far });

  const { title, dispatch, moveNode, removeNode, onNewNote, saveTitle } = useCanvasPageActions({
    canvasId,
    doc,
    apply: applyPatch,
    sizes,
    setSelected,
    setFocusTextarea,
    showToast,
    clearToast,
    rename,
  });
  const stackActions = useCanvasPageStackActions({
    doc,
    apply: applyPatch,
    sizes,
    showToast,
    clearToast,
    getView: live.get,
    setView,
    viewportRef,
  });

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
    learningId: learning.learningId,
    recordLearned: learning.recordLearned,
    markMoving: stackActions.markMoving,
  });
  const createNoteFromQuote = useCanvasPageQuoteNote({
    doc,
    apply: applyPatch,
    markMoving: stackActions.markMoving,
    setSelected,
    setFocusTextarea,
  });
  const { pointer, onSlotClick, onFocus, onEditNote, expandStackTop } = useCanvasPageInteraction({
    live,
    positions,
    dispatch,
    selected,
    setSelected,
    applyPatch,
    moveNode,
    stackActions,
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
    setSelectedLink,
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

  return (
    <div
      className="bear-canvas"
      data-canvas-mode="page"
      data-far={far ? "" : undefined}
      data-far-tiny={far && farTiny ? "" : undefined}
      ref={attachViewport}
      tabIndex={-1}
      data-drop={dragActive ? "" : undefined}
      onPointerDown={pointer.onPointerDown}
      onPointerMove={pointer.onPointerMove}
      onPointerUp={pointer.onPointerUp}
      onKeyDown={pointer.onKeyDown}
      onFocus={onFocus}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <CanvasPageWorld
        worldRef={attachWorld}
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
        openMaterial={openMaterial}
        splitMaterial={splitMaterial}
        placeholders={placeholders}
        dismissPlaceholder={dismissPlaceholder}
        stackActions={stackActions}
        viewScale={displayView.scale}
        far={far}
        onExpandStack={expandStackTop}
        canvasId={canvasId}
        teach={teach}
        ask={ask}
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
        onFromComputer={openFilePicker}
        onFromShelf={() => openDialog("shelf")}
        onPasteUrl={() => openDialog("url")}
        showEmpty={nodes.length === 0 && placeholders.length === 0}
        setFileInput={setFileInput}
        onFileInputChange={onFileInputChange}
      />
      <CanvasPageLayers
        doc={doc}
        viewportRef={viewportRef}
        selected={selected}
        setSelected={setSelected}
        selectedLink={selectedLink}
        setSelectedLink={setSelectedLink}
        positions={positions}
        sizes={sizes}
        view={displayView}
        state={state}
        dispatch={dispatch}
        onRemoveNode={removeNode}
        onFocusCard={focusCard}
        dialog={dialog}
        closeDialog={closeDialog}
        placePicks={placePicks}
        placeUrl={placeUrl}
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
      />
    </div>
  );
}
