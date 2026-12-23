import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { recentCanvasId, resolveCurrentCanvasId, writeCurrentCanvasId } from "../../core/canvas/current.js";
import { useCanvasDoc } from "../../core/canvas/use-canvas-doc.js";
import { CanvasPageCanvas } from "./canvas-page-canvas.js";
import {
  CanvasPageError,
  CanvasPageNoCanvas,
  CanvasPageToast,
  useCanvasPageToast,
} from "./canvas-page-parts.js";

export interface CanvasPageProps {
  canvasId: string | null;
  items: readonly CanvasListItem[];
  create: () => Promise<string | null>;
  trash: (id: string) => Promise<string | null>;
  restore: (id: string) => Promise<boolean>;
  rename: (id: string, title: string) => Promise<boolean>;
  onOpen: (id: string | null) => void;
  itemsLoading?: boolean;
  autoFocusTitle?: boolean;
  onAutoFocusHandled?: () => void;
}

function CanvasPageBody({
  canvasId,
  autoFocusTitle,
  onTitleFocusHandled,
  rename,
}: {
  canvasId: string;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
}): JSX.Element {
  const store = useCanvasDoc(canvasId);
  const [showLoading, setShowLoading] = useState(false);

  useEffect(() => {
    if (store.status !== "loading") return;
    const timer = setTimeout(() => setShowLoading(true), 300);
    return () => clearTimeout(timer);
  }, [store.status, canvasId]);

  if (store.status === "ready" && store.doc !== null) {
    return (
      <CanvasPageCanvas
        canvasId={canvasId}
        doc={store.doc}
        store={store}
        autoFocusTitle={autoFocusTitle}
        onTitleFocusHandled={onTitleFocusHandled}
        rename={rename}
      />
    );
  }
  if (store.status === "missing") {
    return (
      <div className="bear-canvas-page-empty">
        <CanvasPageError message={canvasStrings.missing} />
      </div>
    );
  }
  if (store.status === "error") {
    return (
      <div className="bear-canvas-page-empty">
        <CanvasPageError message={canvasStrings.openFailed(store.error ?? "")} onRetry={store.retry} />
      </div>
    );
  }
  return (
    <div className="bear-canvas-page-empty">
      {showLoading && <p className="bear-page-loading">{canvasStrings.loading}</p>}
    </div>
  );
}

export function CanvasPage({
  canvasId,
  items,
  create,
  restore,
  rename,
  onOpen,
  itemsLoading = false,
  autoFocusTitle = false,
  onAutoFocusHandled,
}: CanvasPageProps): JSX.Element {
  const [creating, setCreating] = useState(false);
  const [focusTitleId, setFocusTitleId] = useState<string | null>(null);
  const { toast, showToast, clearToast } = useCanvasPageToast();
  const seenRef = useRef<Set<string>>(new Set());
  const handledTrashRef = useRef<string | null>(null);
  const effectiveId = canvasId ?? (items.length > 0 ? resolveCurrentCanvasId(items) : null);

  useEffect(() => {
    if (canvasId !== null) {
      writeCurrentCanvasId(canvasId);
      return;
    }
    if (effectiveId === null) return;
    writeCurrentCanvasId(effectiveId);
    onOpen(effectiveId);
  }, [canvasId, effectiveId, onOpen]);

  useEffect(() => {
    if (canvasId === null) return;
    if (items.some((item) => item.id === canvasId)) {
      seenRef.current.add(canvasId);
      if (handledTrashRef.current === canvasId) handledTrashRef.current = null;
      return;
    }
    if (!seenRef.current.has(canvasId)) return;
    if (handledTrashRef.current === canvasId) return;
    handledTrashRef.current = canvasId;
    const next = recentCanvasId(items);
    writeCurrentCanvasId(next);
    showToast(canvasStrings.trashedCanvas, () => {
      void restore(canvasId).then((ok) => {
        if (!ok) return;
        writeCurrentCanvasId(canvasId);
        clearToast();
        onOpen(canvasId);
      });
    });
    onOpen(next);
  }, [canvasId, items, restore, showToast, clearToast, onOpen]);

  const createCanvas = useCallback((): void => {
    if (creating) return;
    setCreating(true);
    void create()
      .then((id) => {
        if (id === null) return;
        writeCurrentCanvasId(id);
        setFocusTitleId(id);
        onOpen(id);
      })
      .finally(() => setCreating(false));
  }, [creating, create, onOpen]);

  const handleTitleFocus = useCallback((): void => {
    setFocusTitleId(null);
    onAutoFocusHandled?.();
  }, [onAutoFocusHandled]);

  return (
    <div className="bear-canvas-page">
      {effectiveId === null ? (
        itemsLoading ? (
          <div className="bear-canvas-page-empty" />
        ) : (
          <CanvasPageNoCanvas creating={creating} onCreate={createCanvas} />
        )
      ) : (
        <CanvasPageBody
          key={effectiveId}
          canvasId={effectiveId}
          autoFocusTitle={focusTitleId === effectiveId || autoFocusTitle}
          onTitleFocusHandled={handleTitleFocus}
          rename={rename}
        />
      )}
      {toast !== null && <CanvasPageToast message={toast.message} onUndo={toast.undo} onClose={clearToast} />}
    </div>
  );
}
