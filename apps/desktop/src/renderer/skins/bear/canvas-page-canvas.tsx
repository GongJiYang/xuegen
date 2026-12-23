import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint, CanvasState } from "@shared/lesson-canvas.js";
import { docToState, randomEdgeId, randomNoteId } from "../../core/canvas/doc-view.js";
import { pageEdges, pageLinks, pageNodes } from "../../core/canvas/page-model.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useCanvasWarm } from "../../core/lesson-canvas/use-live-view.js";
import { fitAll, zoomAt } from "../../core/lesson-canvas/viewport.js";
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
import { useCanvasPageLive } from "./canvas-page-view.js";
import { useCanvasPointer } from "./canvas-view-drag.js";
import { useCanvasSizing, useCanvasWheel } from "./canvas-view-hooks.js";
import { viewportSize } from "./canvas-view-parts.js";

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
  const initialisedRef = useRef(storedView !== null);

  const nodes = useMemo(() => pageNodes(doc), [doc]);
  const edges = useMemo(() => pageEdges(doc), [doc]);
  const links = useMemo(() => pageLinks(doc), [doc]);
  const state = useMemo<CanvasState>(() => docToState(doc), [doc]);
  const positions = useMemo<ReadonlyMap<string, CanvasPoint>>(
    () => new Map(doc.nodes.map((node) => [node.id, { x: node.x, y: node.y }])),
    [doc],
  );
  const obstacles = useMemo(() => doc.nodes.map((node) => ({ x: node.x, y: node.y, w: node.width, h: node.height })), [doc]);

  useEffect(() => {
    if (initialisedRef.current) return;
    const viewport = viewportSize(viewportRef.current);
    if (viewport.w === 0 || viewport.h === 0) return;
    if (nodes.length === 0) {
      initialisedRef.current = true;
      setView({ x: viewport.w / 2, y: viewport.h / 2, scale: 1 });
      return;
    }
    if (!nodes.every((node) => sizes.has(node.id))) return;
    initialisedRef.current = true;
    const rects = nodes.flatMap((node) => {
      const point = positions.get(node.id);
      const size = sizes.get(node.id);
      if (point === undefined || size === undefined) return [];
      return [{ x: point.x, y: point.y, w: size.w, h: size.h }];
    });
    setView(fitAll(rects, viewport));
  }, [nodes, positions, sizes, setView, viewportRef]);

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
    reload,
    showToast,
    obstacles,
  });

  const { title, dispatch, removeNode, onNewNote, saveTitle } = useCanvasPageActions({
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

  const pointer = useCanvasPointer({
    live,
    positions,
    dispatch,
    stack: EMPTY_STACK,
    selected,
    setSelected,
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

  const onSlotClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("button, a, input, textarea, select") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      if (id !== undefined) setSelected(id);
    },
    [setSelected],
  );

  const zoomBy = useCallback(
    (factor: number): void => {
      const viewport = viewportSize(viewportRef.current);
      setView(zoomAt(live.get(), factor, { x: viewport.w / 2, y: viewport.h / 2 }));
    },
    [live, setView, viewportRef],
  );
  const resetZoom = useCallback((): void => {
    const viewport = viewportSize(viewportRef.current);
    const current = live.get();
    setView(zoomAt(current, 1 / current.scale, { x: viewport.w / 2, y: viewport.h / 2 }));
  }, [live, setView, viewportRef]);
  const fitAllNodes = useCallback((): void => {
    const viewport = viewportSize(viewportRef.current);
    const rects = nodes.flatMap((node) => {
      const point = positions.get(node.id);
      const size = sizes.get(node.id);
      if (point === undefined || size === undefined) return [];
      return [{ x: point.x, y: point.y, w: size.w, h: size.h }];
    });
    if (rects.length === 0) {
      setView({ x: viewport.w / 2, y: viewport.h / 2, scale: 1 });
      return;
    }
    setView(fitAll(rects, viewport));
  }, [nodes, positions, sizes, setView, viewportRef]);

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
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="bear-canvas-world" ref={attachWorld}>
        <CanvasEdges
          edges={edges}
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
