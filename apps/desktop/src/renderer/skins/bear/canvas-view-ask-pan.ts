import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import {
  askTargetKey,
  targetOfAskNode,
  type ExpandedAsk,
} from "../../core/lesson-canvas/asks-fold.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";

function sameView(left: CanvasView, right: CanvasView): boolean {
  return (
    Math.abs(left.x - right.x) < 0.5 &&
    Math.abs(left.y - right.y) < 0.5 &&
    Math.abs(left.scale - right.scale) < 0.001
  );
}

export function useAskPan({
  expanded,
  overlay,
  expandedIds,
  positions,
  sizes,
  live,
  viewportRef,
}: {
  expanded: ExpandedAsk | null;
  overlay: boolean;
  expandedIds: readonly string[];
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  live: LiveView;
  viewportRef: RefObject<HTMLElement | null>;
}): void {
  const restoreRef = useRef<{ originalX: number; expected: CanvasView } | null>(null);
  const movedRef = useRef(false);
  const handledRef = useRef<string | null>(null);
  const prevKeyRef = useRef<string | null>(null);
  const { get, animateTo } = live;
  useEffect(() => {
    const target = expanded?.target ?? null;
    const targetKey = askTargetKey(target);
    const previousKey = prevKeyRef.current;
    if (targetKey === null || target === null || expanded === null) {
      prevKeyRef.current = null;
      handledRef.current = null;
      const restore = restoreRef.current;
      const moved = movedRef.current;
      restoreRef.current = null;
      movedRef.current = false;
      if (previousKey === null || restore === null || moved) return;
      const current = get();
      if (!sameView(current, restore.expected)) return;
      const next = { ...current, x: restore.originalX };
      if (Math.abs(next.x - current.x) >= 0.5) animateTo(next);
      return;
    }
    prevKeyRef.current = targetKey;
    const modeKey = overlay ? "overlay" : "side";
    const handleKey = `${targetKey}|${modeKey}`;
    if (overlay) {
      handledRef.current = handleKey;
      restoreRef.current = null;
      return;
    }
    if (handledRef.current === handleKey) return;
    const element = viewportRef.current;
    const viewportW = element?.clientWidth ?? 0;
    const viewportH = element?.clientHeight ?? 0;
    if (viewportW <= 0 || viewportH <= 0) return;
    const cardId = `card:${target.cardN}`;
    const cardPoint = positions.get(cardId);
    const cardSize = sizes.get(cardId);
    if (cardPoint === undefined || cardSize === undefined) return;
    if (expandedIds.length === 0) return;
    const rects: { x: number; y: number; w: number; h: number }[] = [];
    for (const id of expandedIds) {
      const point = positions.get(id);
      const size = sizes.get(id);
      if (point === undefined || size === undefined) return;
      rects.push({ x: point.x, y: point.y, w: size.w, h: size.h });
    }
    const view = get();
    const scale = view.scale;
    let minX = cardPoint.x;
    let maxX = cardPoint.x + cardSize.w;
    let askTop = Number.POSITIVE_INFINITY;
    let askBottom = Number.NEGATIVE_INFINITY;
    for (const rect of rects) {
      minX = Math.min(minX, rect.x);
      maxX = Math.max(maxX, rect.x + rect.w);
      askTop = Math.min(askTop, rect.y);
      askBottom = Math.max(askBottom, rect.y + rect.h);
    }
    const margin = 24;
    const left = minX * scale + view.x;
    const right = maxX * scale + view.x;
    const unionWidth = (maxX - minX) * scale;
    let dx = 0;
    if (unionWidth > viewportW - margin * 2) dx = margin - left;
    else if (right > viewportW - margin) dx = viewportW - margin - right;
    else if (left < margin) dx = margin - left;
    let dy = 0;
    if (expanded.mode === "user") {
      const top = askTop * scale + view.y;
      const bottom = askBottom * scale + view.y;
      const askHeight = (askBottom - askTop) * scale;
      if (askHeight > viewportH - margin * 2) dy = margin - top;
      else if (bottom > viewportH - margin) dy = viewportH - margin - bottom;
      else if (top < margin) dy = margin - top;
    }
    const next = { x: view.x + dx, y: view.y + dy, scale };
    const restore = restoreRef.current;
    if (restore === null || movedRef.current || !sameView(view, restore.expected)) {
      if (restore !== null) movedRef.current = true;
      restoreRef.current = movedRef.current ? null : { originalX: view.x, expected: next };
    } else {
      restoreRef.current = { originalX: restore.originalX, expected: next };
    }
    handledRef.current = handleKey;
    if (Math.abs(next.x - view.x) >= 0.5 || Math.abs(next.y - view.y) >= 0.5) animateTo(next);
  }, [expanded, overlay, expandedIds, positions, sizes, viewportRef, get, animateTo]);
}

export function useCanvasAskGo({
  nodesById,
  drawnIds,
  requestExpanded,
  positions,
  sizes,
  goToNode,
}: {
  nodesById: ReadonlyMap<string, CanvasNodeView>;
  drawnIds: ReadonlySet<string>;
  requestExpanded: (next: ExpandedAsk | null) => boolean;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  goToNode: (id: string) => void;
}): (id: string) => void {
  const pendingRef = useRef<string | null>(null);
  useEffect(() => {
    const pending = pendingRef.current;
    if (pending === null) return;
    if (!positions.has(pending) || !sizes.has(pending)) return;
    pendingRef.current = null;
    goToNode(pending);
  }, [positions, sizes, goToNode]);
  return useCallback(
    (id: string): void => {
      const node = nodesById.get(id);
      if (
        node !== undefined &&
        (node.kind === "ask" || node.kind === "question") &&
        !drawnIds.has(id)
      ) {
        const target = targetOfAskNode(node);
        if (target !== null) {
          requestExpanded({ target, mode: "user" });
          pendingRef.current = id;
          return;
        }
      }
      goToNode(id);
    },
    [nodesById, drawnIds, requestExpanded, goToNode],
  );
}
