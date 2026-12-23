import { useEffect, useMemo, useState, type JSX } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { CANVAS_PAGE_SCALE_MIN } from "../../core/lesson-canvas/viewport.js";
import { randomEdgeId } from "../../core/canvas/doc-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useLearning } from "../../core/settings/learning-context.js";
import { learningValue, normalizeLearning } from "@shared/learning-flow/settings.js";
import { useCanvasWarm } from "../../core/lesson-canvas/use-live-view.js";
import { CanvasEdges } from "./canvas-edges.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasPageNodeList } from "./canvas-page-node-list.js";
import { useCanvasPageMaterial } from "./canvas-page-material.js";
import { useCanvasPageActions } from "./canvas-page-actions.js";
import { CanvasMaterialEmpty, CanvasMaterialMenu } from "./canvas-material-parts.js";
import { ShelfPickerDialog, UrlDialog } from "./material-dialogs.js";
import {
  CanvasPageError,
  CanvasPageNextReady,
  CanvasPageTitle,
  CanvasPageToast,
  CanvasPageZoom,
  useCanvasPageToast,
} from "./canvas-page-parts.js";
import { CanvasPageTools } from "./canvas-page-tools.js";
import { useCanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPageInteraction } from "./canvas-page-interaction.js";
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useCanvasPageViewport } from "./canvas-page-viewport.js";
import { useCanvasPageTeach } from "./canvas-page-teach.js";
import { useCanvasPageCardClicks } from "./canvas-page-clicks.js";
import { useCanvasPageModel } from "./canvas-page-model.js";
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
  const learning = useLearning();
  const ahead = learningValue(normalizeLearning(learning), "ahead");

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

  const teach = useCanvasPageTeach({ canvasId, doc, sizes, live, viewportRef, setView, reload, ahead, showToast });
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

  useEffect(() => {
    if (focusTextarea === null) return;
    const slot = viewportRef.current?.querySelector(`[data-node-slot="${focusTextarea}"]`);
    const area = slot?.querySelector("textarea");
    if (!(area instanceof HTMLTextAreaElement)) return;
    area.focus({ preventScroll: true });
    if (document.activeElement === area) setFocusTextarea(null);
  }, [focusTextarea, doc, sizes, viewportRef]);

  const visibleEdges = useMemo(
    () =>
      stackActions.movingIds.size === 0
        ? edges
        : edges.filter(
            (edge) => !stackActions.movingIds.has(edge.from) && !stackActions.movingIds.has(edge.to),
          ),
    [edges, stackActions.movingIds],
  );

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
      <div className="bear-canvas-world" ref={attachWorld}>
        <CanvasEdges
          edges={visibleEdges}
          pointOf={pointer.pointOf}
          sizes={sizes}
          paragraphTops={paragraphTops}
          selectedLink={selectedLink}
        />
        <CanvasPageNodeList
          nodes={nodes}
          sizes={sizes}
          selected={selected}
          measure={measure}
          onSlotClick={onSlotClick}
          onEditNote={onEditNote}
          onRemoveNode={removeNode}
          openMaterial={openMaterial}
          splitMaterial={splitMaterial}
          placeholders={placeholders}
          dismissPlaceholder={dismissPlaceholder}
          stacks={stackActions.stacks}
          movingIds={stackActions.movingIds}
          viewScale={displayView.scale}
          far={far}
          onExpandStack={expandStackTop}
          canvasId={canvasId}
          teachVersion={teach.teachVersion}
          sectionProgressByMaterial={teach.sectionProgressByMaterial}
          lessonMeta={teach.lessonMeta}
          skeletons={teach.skeletons}
          onTeachSection={teach.onTeachSection}
          onShowSection={teach.onShowSection}
          onNextCard={teach.onNextCard}
          onRetryTeach={teach.onRetryTeach}
          onDismissTeach={teach.onDismissTeach}
        />
      </div>
      <CanvasPageTitle
        title={title}
        autoFocus={autoFocusTitle}
        onFocusHandled={onTitleFocusHandled}
        onSave={saveTitle}
      />
      <CanvasPageZoom
        scale={displayView.scale}
        onZoomOut={() => zoomBy(1 / 1.2)}
        onZoomIn={() => zoomBy(1.2)}
        onReset={resetZoom}
        onFitAll={fitAllNodes}
        onTidy={stackActions.tidy}
        tidyDisabled={stackActions.tidyDisabled}
        leading={
          <CanvasMaterialMenu
            onFromComputer={openFilePicker}
            onFromShelf={() => openDialog("shelf")}
            onPasteUrl={() => openDialog("url")}
          />
        }
      />
      {nodes.length === 0 && placeholders.length === 0 && (
        <CanvasMaterialEmpty
          onFromComputer={openFilePicker}
          onFromShelf={() => openDialog("shelf")}
          onPasteUrl={() => openDialog("url")}
        />
      )}
      <input
        ref={setFileInput}
        type="file"
        multiple
        accept=".pdf,.epub,.md,.markdown,.txt"
        hidden
        onChange={onFileInputChange}
      />
      <CanvasPageTools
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
      />
      {dialog === "shelf" && <ShelfPickerDialog open onClose={closeDialog} onPlace={placePicks} />}
      {dialog === "url" && (
        <UrlDialog open onClose={closeDialog} onPlace={placeUrl} />
      )}
      {store.error !== null && <CanvasPageError message={store.error} onRetry={store.retry} />}
      {toast !== null && (
        <CanvasPageToast
          message={toast.message}
          onUndo={toast.undo}
          undoLabel={toast.undoLabel}
          onClose={clearToast}
        />
      )}
      {teach.nextReadyNodeId !== null && <CanvasPageNextReady onClick={teach.onGoNextReady} />}
    </div>
  );
}
