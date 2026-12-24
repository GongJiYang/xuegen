import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { MATERIAL_HEIGHT_MAX, MATERIAL_WIDTH, type MaterialSource } from "@shared/material.js";
import type { PlacementRect } from "@shared/canvas-placement.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { randomEdgeId } from "../../core/canvas/doc-view.js";
import {
  getFindEntries,
  getFindEntry,
  setFindRequestView,
  startFind,
} from "../../core/canvas/find-store.js";
import {
  FIND_CARD_HEIGHT,
  findItemPlacement,
} from "../../core/canvas/find-view.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { reveal, type CanvasInsets, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";
import { sameView } from "./canvas-page-teach-helpers.js";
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
    entryKey: string,
    source: MaterialSource,
    title: string,
  ) => Promise<MaterialPlaceOutcome>;
  revealSettled: (entryKey: string, height: number) => void;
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
    start: { x: number; y: number },
  ) => Promise<MaterialPlaceOutcome>;
  openDialog: (kind: "url") => void;
}): CanvasPageFind {
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const insetsRef = useRef(visibleInsets);
  const applyRef = useRef(apply);
  const pendingRef = useRef<PendingFlow[]>([]);
  const pendingPlacementsRef = useRef<PlacementRect[]>([]);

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

  useEffect(() => {
    pendingPlacementsRef.current = [];
  }, [doc]);

  const revealEntry = useCallback(
    (key: string, force: boolean, height?: number): void => {
      const entry = getFindEntry(key);
      if (entry === undefined) return;
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w <= 0 || viewport.h <= 0) return;
      const current = live.get();
      if (!force && entry.requestView !== null && !sameView(current, entry.requestView)) return;
      const cardHeight = height ?? (entry.height > 0 ? entry.height : FIND_CARD_HEIGHT);
      const next = reveal(
        current,
        { x: entry.x, y: entry.y, w: entry.width, h: cardHeight },
        viewport,
        insetsRef.current,
      );
      if (next !== current) {
        setView(next);
        setFindRequestView(key, next);
      }
    },
    [live, setView, viewportRef],
  );

  const revealSettled = useCallback(
    (entryKey: string, height: number): void => {
      revealEntry(entryKey, false, height);
    },
    [revealEntry],
  );

  const placeFindSourceAt = useCallback(
    (entryKey: string, source: MaterialSource, title: string): Promise<MaterialPlaceOutcome> => {
      const entry = getFindEntry(entryKey);
      if (entry === undefined) return Promise.resolve({ ok: false, error: "找不到这张小卡" });
      const cardHeight = entry.height > 0 ? entry.height : FIND_CARD_HEIGHT;
      const docObstacles: PlacementRect[] = docRef.current.nodes.map((node) => ({
        x: node.x,
        y: node.y,
        w: node.width,
        h: node.height,
      }));
      const otherCards: PlacementRect[] = getFindEntries()
        .filter((other) => other.canvasId === canvasId && other.key !== entryKey)
        .map((other) => ({
          x: other.x,
          y: other.y,
          w: other.width,
          h: other.height > 0 ? other.height : FIND_CARD_HEIGHT,
        }));
      const card: PlacementRect = {
        x: entry.x,
        y: entry.y,
        w: entry.width,
        h: cardHeight,
      };
      const point = findItemPlacement({
        card,
        obstacles: [...docObstacles, ...otherCards, ...pendingPlacementsRef.current],
      });
      const reserved: PlacementRect = {
        x: point.x,
        y: point.y,
        w: MATERIAL_WIDTH,
        h: MATERIAL_HEIGHT_MAX,
      };
      pendingPlacementsRef.current.push(reserved);
      return placeSourceAt(source, title, point).then((result) => {
        if (!result.ok) {
          pendingPlacementsRef.current = pendingPlacementsRef.current.filter(
            (rect) => rect !== reserved,
          );
        }
        return result;
      });
    },
    [canvasId, placeSourceAt],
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
      if (key !== null) revealEntry(key, true);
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
      if (key !== null) revealEntry(key, true);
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
  return {
    startForNode,
    startForText,
    goToNode,
    connectFlow,
    placeSourceAt: placeFindSourceAt,
    revealSettled,
    openPasteUrl,
  };
}
