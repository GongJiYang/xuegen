import { useCallback, useRef, useState } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasesResource } from "../../core/canvas/use-canvases.js";
import { useCanvasTrash, type CanvasTrashView } from "../../core/canvas/use-canvas-trash.js";
import { resolveCurrentCanvasId, writeCurrentCanvasId } from "../../core/canvas/current.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { CanvasPageProps } from "./canvas-page.js";

export interface ShellCanvasSidebar {
  canvases: readonly CanvasListItem[];
  canvasId: string | null;
  onOpenCanvas: (id: string) => void;
  onCreateCanvas: () => void;
  onRenameCanvas: (id: string, title: string) => void;
  onTrashCanvas: (id: string) => void;
}

export function useShellCanvas(
  canvases: CanvasesResource,
  page: NavPage,
  goPage: (page: NavPage) => void,
): {
  sidebar: ShellCanvasSidebar;
  page: CanvasPageProps;
  trash: CanvasTrashView;
  trashCount: number;
} {
  const trash = useCanvasTrash();
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const creatingRef = useRef(false);
  const { create, trash: trashCanvas, restore, rename, items, status } = canvases;

  const openCanvas = useCallback(
    (id: string): void => {
      writeCurrentCanvasId(id);
      setCanvasId(id);
      goPage("canvas");
    },
    [goPage],
  );

  const createCanvas = useCallback((): void => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    void create()
      .then((id) => {
        creatingRef.current = false;
        if (id === null) return;
        writeCurrentCanvasId(id);
        setCanvasId(id);
        setFocusId(id);
        goPage("canvas");
      })
      .catch(() => {
        creatingRef.current = false;
      });
  }, [create, goPage]);

  const renameCanvas = useCallback(
    (id: string, title: string): void => {
      void rename(id, title);
    },
    [rename],
  );

  const trashFromSidebar = useCallback(
    (id: string): void => {
      void trashCanvas(id);
    },
    [trashCanvas],
  );

  const onOpen = useCallback((id: string | null): void => {
    setCanvasId(id);
  }, []);

  const onAutoFocusHandled = useCallback((): void => {
    setFocusId(null);
  }, []);

  const activeId = canvasId ?? (page === "canvas" ? resolveCurrentCanvasId(items) : null);

  return {
    sidebar: {
      canvases: items,
      canvasId: activeId,
      onOpenCanvas: openCanvas,
      onCreateCanvas: createCanvas,
      onRenameCanvas: renameCanvas,
      onTrashCanvas: trashFromSidebar,
    },
    page: {
      canvasId,
      items,
      create,
      trash: trashCanvas,
      restore,
      rename,
      onOpen,
      itemsLoading: status === "loading",
      autoFocusTitle: focusId !== null && focusId === canvasId,
      onAutoFocusHandled,
    },
    trash,
    trashCount: trash.entries.length,
  };
}
