import { useCallback, useState, type JSX, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasState } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { CanvasPageTools } from "./canvas-page-tools.js";
import { ShelfPickerDialog, UrlDialog } from "./material-dialogs.js";
import {
  CanvasPageAnswerReady,
  CanvasPageBackButton,
  CanvasPageError,
  CanvasPageNextReady,
  CanvasPageToast,
} from "./canvas-page-parts.js";
import { CanvasAskBox } from "./canvas-ask-box.js";
import { CanvasSelectionBar } from "./canvas-selection-bar.js";
import { useCanvasBackDrop } from "./canvas-page-back-overlap.js";
import type { CanvasPageAsk } from "./canvas-page-ask.js";
import type { WhyBadgeRect } from "../../core/canvas/link-view.js";
import type { CanvasPageBack } from "./canvas-page-learning.js";
import type { MaterialDialogKind, MaterialPlaceOutcome } from "./canvas-material-add.js";
import type { MaterialPick } from "./material-dialogs.js";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";

interface ToastState {
  message: string;
  undo?: (() => void) | undefined;
  undoLabel?: string | undefined;
}

export function CanvasPageLayers({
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
  onFindNode,
  linkOrigin,
  linkBadge,
  onRemoveLink,
  onRevealLinkNode,
  visibleInsets,
  dialog,
  closeDialog,
  placePicks,
  placeUrl,
  error,
  onRetryError,
  toast,
  onClearToast,
  nextReadyNodeId,
  onGoNextReady,
  answerReadyNodeId,
  onGoAnswerReady,
  back,
  onBack,
  onDismissBack,
  showAsk,
  canvasId,
  ask,
  createNoteFromQuote,
  onAskBoxHeight,
  related,
  onGoRelated,
  viewOnly = false,
}: {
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
  onFindNode: (id: string) => void;
  linkOrigin: string | null;
  linkBadge: WhyBadgeRect | null;
  onRemoveLink: (id: string) => void;
  onRevealLinkNode: (id: string) => void;
  visibleInsets: CanvasInsets;
  dialog: MaterialDialogKind;
  closeDialog: () => void;
  placePicks: (picks: MaterialPick[]) => void;
  placeUrl: (source: { url: string }) => Promise<MaterialPlaceOutcome>;
  error: string | null;
  onRetryError: () => void;
  toast: ToastState | null;
  onClearToast: () => void;
  nextReadyNodeId: string | null;
  onGoNextReady: () => void;
  answerReadyNodeId: string | null;
  onGoAnswerReady: () => void;
  back: CanvasPageBack | null;
  onBack: () => void;
  onDismissBack: () => void;
  showAsk: boolean;
  canvasId: string;
  ask: CanvasPageAsk;
  createNoteFromQuote: (text: string, nodeId: string) => void;
  onAskBoxHeight?: ((height: number) => void) | undefined;
  related?: readonly RelatedConcept[] | undefined;
  onGoRelated?: ((nodeId: string) => void) | undefined;
  viewOnly?: boolean | undefined;
}): JSX.Element {
  const findOn = useCanvasPlugin("find");
  const [toolLayoutVersion, setToolLayoutVersion] = useState(0);
  const onToolPlacementChange = useCallback((): void => {
    setToolLayoutVersion((version) => version + 1);
  }, []);
  const backTop = useCanvasBackDrop({
    viewportRef,
    back,
    selected,
    doc,
    positions,
    sizes,
    view: settledView,
    toolVersion: toolLayoutVersion,
  });
  return (
    <>
      <CanvasPageTools
        doc={doc}
        viewportRef={viewportRef}
        selected={selected}
        setSelected={setSelected}
        selectedLink={selectedLink}
        setSelectedLink={setSelectedLink}
        positions={positions}
        sizes={sizes}
        view={view}
        state={state}
        dispatch={dispatch}
        onRemoveNode={onRemoveNode}
        onFocusCard={onFocusCard}
        onFindNode={findOn ? onFindNode : undefined}
        linkOrigin={linkOrigin}
        linkBadge={linkBadge}
        onRemoveLink={onRemoveLink}
        onRevealLinkNode={onRevealLinkNode}
        visibleInsets={visibleInsets}
        settledView={settledView}
        related={related}
        onGoRelated={onGoRelated}
        onPlacementChange={onToolPlacementChange}
        viewOnly={viewOnly}
      />
      {dialog === "shelf" && <ShelfPickerDialog open onClose={closeDialog} onPlace={placePicks} />}
      {dialog === "url" && <UrlDialog open onClose={closeDialog} onPlace={placeUrl} />}
      {error !== null && <CanvasPageError message={error} onRetry={onRetryError} />}
      {toast !== null && (
        <CanvasPageToast
          message={toast.message}
          onUndo={toast.undo}
          undoLabel={toast.undoLabel}
          onClose={onClearToast}
        />
      )}
      {nextReadyNodeId !== null && <CanvasPageNextReady onClick={onGoNextReady} />}
      {answerReadyNodeId !== null && <CanvasPageAnswerReady onClick={onGoAnswerReady} />}
      {back !== null && (
        <CanvasPageBackButton
          label={canvasStrings.backTo(back.title)}
          top={backTop}
          onBack={onBack}
          onClose={onDismissBack}
        />
      )}
      {showAsk && (
        <CanvasAskBox
          canvasId={canvasId}
          context={ask.context}
          onClearContext={ask.onClearContext}
          onSend={ask.onSend}
          onFind={ask.onFind}
          focusRequest={ask.focusRequest}
          onHeight={onAskBoxHeight}
          viewOnly={viewOnly}
        />
      )}
      {!viewOnly && (
        <CanvasSelectionBar viewportRef={viewportRef} onAsk={ask.onAskQuote} onNote={createNoteFromQuote} />
      )}
    </>
  );
}
