import { useCallback, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import * as client from "../../core/client.js";
import type { PlacementRect } from "../../core/canvas/material-placement.js";
import { requestMaterialSplit } from "../../core/canvas/material-split-request.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { useCanvasMaterialAdd, type MaterialAddController } from "./canvas-material-add.js";

export interface CanvasPageMaterialController extends MaterialAddController {
  openMaterial: (file: string) => void;
  splitMaterial: (nodeId: string) => Promise<{ ok: boolean; error?: string }>;
}

export function useCanvasPageMaterial({
  canvasId,
  viewportRef,
  getView,
  setView,
  reload,
  showToast,
  obstacles,
  visibleInsets,
  viewOnly = false,
}: {
  canvasId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  getView: () => CanvasView;
  setView: (view: CanvasView) => void;
  reload: () => Promise<CanvasDoc | null>;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  obstacles: readonly PlacementRect[];
  visibleInsets: CanvasInsets;
  viewOnly?: boolean | undefined;
}): CanvasPageMaterialController {
  const controller = useCanvasMaterialAdd({
    canvasId,
    viewportRef,
    getView,
    setView,
    reload,
    obstacles,
    visibleInsets,
    viewOnly,
  });

  const openMaterial = useCallback(
    (file: string): void => {
      void client.data({ kind: "material.open", file }).then((result) => {
        if (!result.ok) showToast(result.error);
      });
    },
    [showToast],
  );

  const splitMaterial = useCallback(
    async (nodeId: string): Promise<{ ok: boolean; error?: string }> => {
      const reply = await requestMaterialSplit(canvasId, nodeId);
      if (reply.ok) {
        reload();
        return { ok: true };
      }
      return { ok: false, error: reply.error };
    },
    [canvasId, reload],
  );

  return { ...controller, openMaterial, splitMaterial };
}
