import { useEffect, useMemo, useState, type JSX } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint, CanvasState } from "@shared/lesson-canvas.js";
import { docToState, randomEdgeId, randomNoteId } from "../../core/canvas/doc-view.js";
import { pageEdges, pageLinks, pageNodes } from "../../core/canvas/page-model.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useCanvasWarm } from "../../core/lesson-canvas/use-live-view.js";
import { CanvasEdges } from "./canvas-edges.js";
import { useCanvasDoubleClick } from "./canvas-double-click.js";
import { useCanvasLinkDrag, useCanvasSelection } from "./canvas-link-drag.js";
import { CanvasPageNodeList } from "./canvas-page-node-list.js";
import { useCanvasPageMaterial } from "./canvas-page-material.js";
import { useCanvasPageActions } from "./canvas-page-actions.js";
import { CanvasMaterialEmpty, CanvasMaterialMenu } from "./canvas-material-parts.js";
import { ShelfPickerDialog, UrlDialog } from "./material-dialogs.js";
import {
  CanvasPageError,
  CanvasPageTitle,
  CanvasPageToast,
  CanvasPageZoom,
  useCanvasPageToast,
} from "./canvas-page-parts.js";
import { CanvasPageTools } from "./canvas-page-tools.js";
import { useCanvasPageSelection } from "./canvas-page-selection.js";
import { useCanvasPageStackActions } from "./canvas-page-stack.js";
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useCanvasPageViewport } from "./canvas-page-viewport.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { useCanvasSizing, useCanvasWheel } from "./canvas-view-hooks.js";

const EMPTY_STACK = { panes: [] as readonly unknown[], close: (_index: number): void => undefined };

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
  const { sizes, paragraphTops, measure } = useCanvasSizing();
  const { selected, setSelected, selectedLink, setSelectedLink } = useCanvasSelection();
  const { toast, showToast, clearToast } = useCanvasPageToast();
  const [focusTextarea, setFocusTextarea] = useState<string | null>(null);

  const nodes = useMemo(() => pageNodes(doc), [doc]);
  const edges = useMemo(() => pageEdges(doc), [doc]);
  const links = useMemo(() => pageLinks(doc), [doc]);
  const state = useMemo<CanvasState>(() => docToState(doc), [doc]);
  const positions = useMemo<ReadonlyMap<string, CanvasPoint>>(
    () => new Map(doc.nodes.map((node) => [node.id, { x: node.x, y: node.y }])),
    [doc],
  );
  const obstacles = useMemo(() => doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height })), [doc]);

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

  const { title, dispatch, removeNode, onNewNote, saveTitle } = useCanvasPageActions({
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

  useEffect(() => {
    if (selected === null) return;
    applyPatch({ raiseNodes: [selected] });
  }, [selected, applyPatch]);

  const pointer = useCanvasPointer({
    live,
    positions,
    dispatch,
    stack: EMPTY_STACK,
    selected,
    setSelected,
    onNodeDown: setSelected,
  });
  useCanvasWarm(viewportRef, true);
  useCanvasWheel(viewportRef, live);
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
  useCanvasDoubleClick({
    viewportRef,
    getView: live.get,
    notes: state.notes,
    dispatch,
    onNewNote,
    nextNoteId: randomNoteId,
  });

  useEffect(() => {
    if (focusTextarea === null) return;
    const slot = viewportRef.current?.querySelector(`[data-node-slot="${focusTextarea}"]`);
    const area = slot?.querySelector("textarea");
    if (!(area instanceof HTMLTextAreaElement)) return;
    area.focus({ preventScroll: true });
    if (document.activeElement === area) setFocusTextarea(null);
  }, [focusTextarea, doc, sizes, viewportRef]);

  const { onSlotClick, onFocus } = useCanvasPageSelection(setSelected);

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
      ref={attachViewport}
      tabIndex={-1}
      data-panning={pointer.panning ? "" : undefined}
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
          positions={positions}
          sizes={sizes}
          selected={selected}
          measure={measure}
          onSlotClick={onSlotClick}
          dispatch={dispatch}
          removeNode={removeNode}
          openMaterial={openMaterial}
          splitMaterial={splitMaterial}
          placeholders={placeholders}
          dismissPlaceholder={dismissPlaceholder}
          stacks={stackActions.stacks}
          movingIds={stackActions.movingIds}
          viewScale={displayView.scale}
          onExpandStack={stackActions.expandStack}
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
      />
      {dialog === "shelf" && (
        <ShelfPickerDialog
          open
          onClose={closeDialog}
          onPlace={placePicks}
        />
      )}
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
    </div>
  );
}
