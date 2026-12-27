import { useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from "react";
import { canvasStrings } from "../../core/canvas/strings.js";
import { ViewModeButton } from "./view-mode-button.js";

export function CanvasPageTitle({
  title,
  autoFocus,
  onFocusHandled,
  onSave,
}: {
  title: string;
  autoFocus: boolean;
  onFocusHandled: () => void;
  onSave: (title: string) => void;
}): JSX.Element {
  const [editing, setEditing] = useState(autoFocus);
  const [draft, setDraft] = useState(title);
  const doneRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
    onFocusHandled();
  }, [autoFocus, onFocusHandled]);

  useEffect(() => {
    if (!editing || autoFocus) return;
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    input.setSelectionRange(0, 0);
    input.scrollLeft = 0;
  }, [editing, autoFocus]);

  const start = (): void => {
    doneRef.current = false;
    setDraft(title);
    setEditing(true);
  };

  const commit = (): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setEditing(false);
    onSave(draft.trim());
  };

  const cancel = (): void => {
    doneRef.current = true;
    setEditing(false);
    setDraft(title);
  };

  const shown = title === "" ? canvasStrings.titlePlaceholder : title;

  return (
    <div className="bear-canvas-page-title">
      {editing ? (
        <input
          ref={inputRef}
          className="bear-input bear-input--sm"
          placeholder={canvasStrings.titlePlaceholder}
          value={draft}
          autoFocus={autoFocus}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              cancel();
              return;
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            commit();
          }}
        />
      ) : (
        <button
          type="button"
          className="bear-btn bear-btn-ghost bear-canvas-title-btn"
          data-empty={title === "" ? "" : undefined}
          title={shown}
          onClick={start}
        >
          <span className="bear-canvas-title-text">{shown}</span>
        </button>
      )}
    </div>
  );
}

export function CanvasPageZoom({
  scale,
  onZoomOut,
  onZoomIn,
  onReset,
  onFitAll,
  onTidy,
  tidyDisabled = false,
  leading,
  viewOnly = false,
  onToggleView,
}: {
  scale: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onReset: () => void;
  onFitAll: () => void;
  onTidy?: (() => void) | undefined;
  tidyDisabled?: boolean | undefined;
  leading?: ReactNode;
  viewOnly?: boolean | undefined;
  onToggleView?: (() => void) | undefined;
}): JSX.Element {
  return (
    <div className="bear-canvas-tools">
      <div className="bear-float">
        {leading}
        <button type="button" className="bear-float-btn" aria-label={canvasStrings.zoomOut} onClick={onZoomOut}>
          −
        </button>
        <button type="button" className="bear-float-btn" onClick={onReset}>
          {Math.round(scale * 100)}%
        </button>
        <button type="button" className="bear-float-btn" aria-label={canvasStrings.zoomIn} onClick={onZoomIn}>
          ＋
        </button>
        {onTidy !== undefined && (
          <button
            type="button"
            className="bear-float-btn"
            disabled={tidyDisabled}
            title={tidyDisabled ? canvasStrings.tidyNone : undefined}
            onClick={onTidy}
          >
            {canvasStrings.tidy}
          </button>
        )}
        <button type="button" className="bear-float-btn" onClick={onFitAll}>
          {canvasStrings.fitAll}
        </button>
        {onToggleView !== undefined && (
          <ViewModeButton
            className="bear-float-btn bear-view-btn"
            pressed={viewOnly}
            onToggle={onToggleView}
            label={canvasStrings.view}
            title={canvasStrings.viewTitle}
          />
        )}
      </div>
    </div>
  );
}

export function CanvasPageError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: (() => void) | undefined;
}): JSX.Element {
  return (
    <div className="bear-canvas-error bear-card bear-card--sm" role="status">
      <span>{message}</span>
      {onRetry !== undefined && (
        <button type="button" className="bear-btn bear-btn-ghost" onClick={onRetry}>
          {canvasStrings.retry}
        </button>
      )}
    </div>
  );
}

export function CanvasPageToast({
  message,
  onUndo,
  undoLabel,
  onClose,
}: {
  message: string;
  onUndo?: (() => void) | undefined;
  undoLabel?: string | undefined;
  onClose: () => void;
}): JSX.Element {
  useEffect(() => {
    const timer = setTimeout(onClose, 6000);
    return () => clearTimeout(timer);
  }, [message, onClose]);
  return (
    <div className="bear-canvas-toast bear-float" role="status">
      <span>{message}</span>
      {onUndo !== undefined && (
        <>
          <span className="bear-float-sep" />
          <button type="button" className="bear-float-btn" onClick={onUndo}>
            {undoLabel ?? canvasStrings.undo}
          </button>
        </>
      )}
    </div>
  );
}

export function CanvasPageNextReady({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <div className="bear-canvas-toast bear-canvas-next-ready bear-float" role="status">
      <button type="button" className="bear-float-btn" onClick={onClick}>
        {canvasStrings.teachNextReady}
      </button>
    </div>
  );
}

export function CanvasPageBackButton({
  label,
  top,
  onBack,
  onClose,
}: {
  label: string;
  top: number | null;
  onBack: () => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <div className="bear-float bear-canvas-back" role="group" style={{ top: top ?? undefined }}>
      <button type="button" className="bear-float-btn" onClick={onBack}>
        {label}
      </button>
      <button
        type="button"
        className="bear-float-btn"
        aria-label={canvasStrings.backClose}
        onClick={onClose}
      >
        ×
      </button>
    </div>
  );
}

export function CanvasPageAnswerReady({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <div className="bear-canvas-toast bear-canvas-next-ready bear-float" role="status">
      <button type="button" className="bear-float-btn" onClick={onClick}>
        {canvasStrings.askReady}
      </button>
    </div>
  );
}

export function CanvasPageNoCanvas({
  creating,
  onCreate,
}: {
  creating: boolean;
  onCreate: () => void;
}): JSX.Element {
  return (
    <div className="bear-canvas-page-empty">
      <p>{canvasStrings.noCanvas}</p>
      <button
        type="button"
        className="bear-btn bear-btn-primary"
        disabled={creating}
        onClick={onCreate}
      >
        {canvasStrings.newCanvas}
      </button>
    </div>
  );
}

export function useCanvasPageToast(): {
  toast: { message: string; undo?: (() => void) | undefined; undoLabel?: string | undefined } | null;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
} {
  const [toast, setToast] = useState<{
    message: string;
    undo?: (() => void) | undefined;
    undoLabel?: string | undefined;
  } | null>(null);
  const showToast = useCallback(
    (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => {
      if (undo === undefined) {
        setToast({ message });
        return;
      }
      setToast(undoLabel === undefined ? { message, undo } : { message, undo, undoLabel });
    },
    [],
  );
  const clearToast = useCallback(() => setToast(null), []);
  return { toast, showToast, clearToast };
}
