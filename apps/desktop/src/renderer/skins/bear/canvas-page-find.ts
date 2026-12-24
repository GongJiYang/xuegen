import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { MaterialSource } from "@shared/material.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { randomEdgeId } from "../../core/canvas/doc-view.js";
import { getFindEntry, startFind } from "../../core/canvas/find-store.js";
import { FIND_CARD_HEIGHT, FIND_CARD_WIDTH } from "../../core/canvas/find-view.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { reveal, type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";
import { viewportSize } from "./canvas-view-parts.js";

interface PendingFlow {
  sourceId: string;
  targetId: string;
}

export interface CanvasPageFind {
  startForNode: (nodeId: string) => void;
  startForText: (text: string, nodeId: string | null) => void;
  goToNode: (nodeId: string) => void;
  connectFlow: (sourceId: string | null, targetId: string) => void;
  placeSourceAt: (
    source: MaterialSource,
    title: string,
    start: CanvasPoint,
  ) => Promise<MaterialPlaceOutcome>;
  openPasteUrl: () => void;
}

export function useCanvasPageFind({
  canvasId,
  doc,
  sizes,
  live,
  viewportRef,
  setView,
  setSelected,
  visibleInsets,
  apply,
  placeSourceAt,
  openDialog,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  setView: (view: CanvasView) => void;
  setSelected: (id: string | null) => void;
  visibleInsets: CanvasInsets;
  apply: CanvasDocStore["apply"];
  placeSourceAt: (
    source: MaterialSource,
    title: string,
    start: CanvasPoint,
  ) => Promise<MaterialPlaceOutcome>;
  openDialog: (kind: "url") => void;
}): CanvasPageFind {
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const insetsRef = useRef(visibleInsets);
  const applyRef = useRef(apply);
  const pendingRef = useRef<PendingFlow[]>([]);

  const flushPending = useCallback((): void => {
    const current = docRef.current;
    const keep: PendingFlow[] = [];
    for (const pending of pendingRef.current) {
      const hasSource = current.nodes.some((node) => node.id === pending.sourceId);
      if (!hasSource) continue;
      const hasTarget = current.nodes.some((node) => node.id === pending.targetId);
      if (!hasTarget) {
        keep.push(pending);
        continue;
      }
      const exists = current.edges.some(
        (edge) =>
          (edge.fromNode === pending.sourceId && edge.toNode === pending.targetId) ||
          (edge.fromNode === pending.targetId && edge.toNode === pending.sourceId),
      );
      if (exists) continue;
      applyRef.current({
        addEdges: [
          {
            id: randomEdgeId(),
            fromNode: pending.sourceId,
            toNode: pending.targetId,
            xuegen: { by: "flow" },
          },
        ],
      });
    }
    pendingRef.current = keep;
  }, []);

  useEffect(() => {
    docRef.current = doc;
    sizesRef.current = sizes;
    insetsRef.current = visibleInsets;
    applyRef.current = apply;
    flushPending();
  }, [doc, sizes, visibleInsets, apply, flushPending]);

  const revealEntry = useCallback(
    (key: string): void => {
      const entry = getFindEntry(key);
      if (entry === undefined) return;
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w <= 0 || viewport.h <= 0) return;
      const current = live.get();
      const next = reveal(
        current,
        { x: entry.x, y: entry.y, w: FIND_CARD_WIDTH, h: FIND_CARD_HEIGHT },
        viewport,
        insetsRef.current,
      );
      if (next !== current) setView(next);
    },
    [live, setView, viewportRef],
  );

  const startForNode = useCallback(
    (nodeId: string): void => {
      const viewport = viewportSize(viewportRef.current);
      const key = startFind({
        canvasId,
        doc: docRef.current,
        nodeId,
        text: "",
        prefer: "auto",
        view: live.get(),
        viewport,
      });
      if (key !== null) revealEntry(key);
    },
    [canvasId, live, revealEntry, viewportRef],
  );

  const startForText = useCallback(
    (text: string, nodeId: string | null): void => {
      if (text.trim() === "") return;
      const viewport = viewportSize(viewportRef.current);
      const key = startFind({
        canvasId,
        doc: docRef.current,
        nodeId,
        text,
        prefer: "auto",
        view: live.get(),
        viewport,
      });
      if (key !== null) revealEntry(key);
    },
    [canvasId, live, revealEntry, viewportRef],
  );

  const goToNode = useCallback(
    (nodeId: string): void => {
      const node = docRef.current.nodes.find((entry) => entry.id === nodeId);
      if (node === undefined) return;
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w > 0 && viewport.h > 0) {
        const size = sizesRef.current.get(nodeId);
        const rect = { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height };
        setView(reveal(live.get(), rect, viewport, insetsRef.current));
      }
      setSelected(nodeId);
    },
    [live, setSelected, setView, viewportRef],
  );

  const connectFlow = useCallback(
    (sourceId: string | null, targetId: string): void => {
      if (sourceId === null) return;
      const duplicate = pendingRef.current.some(
        (entry) => entry.sourceId === sourceId && entry.targetId === targetId,
      );
      if (!duplicate) pendingRef.current.push({ sourceId, targetId });
      flushPending();
    },
    [flushPending],
  );

  const openPasteUrl = useCallback((): void => openDialog("url"), [openDialog]);
  return { startForNode, startForText, goToNode, connectFlow, placeSourceAt, openPasteUrl };
}
