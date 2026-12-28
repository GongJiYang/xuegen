import { useEffect, type JSX, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint, CanvasState } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import type { CanvasPageMaterialController } from "./canvas-page-material.js";
import type { CanvasPageStackActions } from "./canvas-page-stack.js";
import type { CanvasPageTeach } from "./canvas-page-teach.js";
import type { CanvasPageAsk } from "./canvas-page-ask.js";
import type { CanvasPageBack } from "./canvas-page-learning.js";
import type { CanvasPageLinks } from "./canvas-page-links.js";
import type { CanvasPageFind } from "./canvas-page-find.js";
import { CanvasPageHud } from "./canvas-page-hud.js";
import { CanvasPageLayers } from "./canvas-page-layers.js";

export function CanvasPageOverlays({
  canvasId,
  doc,
  viewportRef,
  selected,
  setSelected,
  selectedLink,
  setSelectedLink,
  positions,
  sizes,
  view,
  settledView,
  state,
  dispatch,
  onRemoveNode,
  onFocusCard,
  linkOrigin,
  linkBadge,
  onRemoveLink,
  onRevealLinkNode,
  visibleInsets,
  store,
  toast,
  clearToast,
  teach,
  ask,
  back,
  onBack,
  onDismissBack,
  showAsk,
  createNoteFromQuote,
  setAskBoxHeight,
  related,
  onGoRelated,
  material,
  stackActions,
  find,
  title,
  autoFocusTitle,
  onTitleFocusHandled,
  saveTitle,
  zoomBy,
  resetZoom,
  fitAllNodes,
  empty,
  far,
  viewOnly = false,
  onToggleView,
  hideTitle = false,
}: {
  canvasId: string;
  doc: CanvasDoc;
  viewportRef: RefObject<HTMLDivElement | null>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  selectedLink: string | null;
  setSelectedLink: (id: string | null) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  view: CanvasView;
  settledView: CanvasView;
  state: CanvasState;
  dispatch: (action: CanvasAction) => void;
  onRemoveNode: (id: string) => void;
  onFocusCard: (id: string) => void;
  linkOrigin: string | null;
  linkBadge: CanvasPageLinks["linkBadge"];
  onRemoveLink: (id: string) => void;
  onRevealLinkNode: (id: string) => void;
  visibleInsets: CanvasInsets;
  store: CanvasDocStore;
  toast: { message: string; undo?: (() => void) | undefined; undoLabel?: string | undefined } | null;
  clearToast: () => void;
  teach: CanvasPageTeach;
  ask: CanvasPageAsk;
  back: CanvasPageBack | null;
  onBack: () => void;
  onDismissBack: () => void;
  showAsk: boolean;
  createNoteFromQuote: (text: string, nodeId: string) => void;
  setAskBoxHeight: (height: number) => void;
  related: readonly { id: string; title: string }[];
  onGoRelated: (nodeId: string) => void;
  material: CanvasPageMaterialController;
  stackActions: CanvasPageStackActions;
  find: CanvasPageFind;
  title: string;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  saveTitle: (title: string) => void;
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
  fitAllNodes: () => void;
  empty: boolean;
  far: boolean;
  viewOnly?: boolean | undefined;
  onToggleView: () => void;
  hideTitle?: boolean | undefined;
}): JSX.Element {
  const askOn = useCanvasPlugin("ask");
  useEffect(() => {
    if (!askOn) setAskBoxHeight(0);
  }, [askOn, setAskBoxHeight]);
  return (
    <>
      <CanvasPageHud
        title={title}
        autoFocusTitle={autoFocusTitle}
        onTitleFocusHandled={onTitleFocusHandled}
        onSaveTitle={saveTitle}
        scale={view.scale}
        onZoomOut={() => zoomBy(1 / 1.2)}
        onZoomIn={() => zoomBy(1.2)}
        onReset={resetZoom}
        onFitAll={fitAllNodes}
        onTidy={stackActions.tidy}
        tidyDisabled={stackActions.tidyDisabled}
        onFromComputer={material.openFilePicker}
        onFromShelf={() => material.openDialog("shelf")}
        onPasteUrl={() => material.openDialog("url")}
        showEmpty={empty}
        setFileInput={material.setFileInput}
        onFileInputChange={material.onFileInputChange}
        plugins={doc.xuegen.plugins}
        subject={doc.xuegen.subject}
        apply={store.apply}
        viewOnly={viewOnly}
        onToggleView={onToggleView}
        hideTitle={hideTitle}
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
        view={view}
        settledView={settledView}
        state={state}
        dispatch={dispatch}
        onRemoveNode={onRemoveNode}
        onFocusCard={onFocusCard}
        onFindNode={find.startForNode}
        linkOrigin={linkOrigin}
        linkBadge={linkBadge}
        onRemoveLink={onRemoveLink}
        onRevealLinkNode={onRevealLinkNode}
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
        back={back}
        onBack={onBack}
        onDismissBack={onDismissBack}
        showAsk={showAsk && askOn}
        canvasId={canvasId}
        ask={ask}
        createNoteFromQuote={createNoteFromQuote}
        onAskBoxHeight={far || !askOn ? undefined : setAskBoxHeight}
        related={related}
        onGoRelated={onGoRelated}
        viewOnly={viewOnly}
      />
    </>
  );
}
