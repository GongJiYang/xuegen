import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { CanvasDocEdge, CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import {
  placeLinkTool,
  placeNodeTool,
  type NodeToolPlacement,
  type PlaceRect,
  type PlaceSize,
} from "../../core/canvas/node-tool-place.js";

export interface CanvasToolPlaceState {
  active: boolean;
  pending: boolean;
  placement: NodeToolPlacement | null;
}

interface MeasuredTool {
  key: string;
  size: PlaceSize;
  placement: NodeToolPlacement | null;
}

export interface CanvasToolEnvironment {
  visible: PlaceRect;
  topRow: PlaceRect[];
  belowAvoid: PlaceRect[];
}

const SIDE_MARGIN = 8;
const OVERLAY_SELECTOR =
  ".bear-canvas-back, .bear-canvas-why, .bear-canvas-toast, .bear-canvas-next-ready, .bear-canvas-sel-float, .bear-canvas-error, .bear-canvas-multi";

function relativeRect(element: Element, canvas: DOMRect): PlaceRect | null {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return null;
  const left = rect.left - canvas.left;
  const top = rect.top - canvas.top;
  return { left, top, right: left + rect.width, bottom: top + rect.height };
}

export function measureCanvasToolEnvironment(
  element: HTMLElement,
  canvasWidth: number,
  canvasHeight: number,
  bottomInset: number,
): CanvasToolEnvironment {
  const canvasRect = element.getBoundingClientRect();
  const topRow: PlaceRect[] = [];
  for (const selector of [".bear-canvas-page-title", ".bear-canvas-tools"]) {
    const found = element.querySelector<HTMLElement>(selector);
    if (found === null) continue;
    const rect = relativeRect(found, canvasRect);
    if (rect !== null) topRow.push(rect);
  }
  const topRowBottom = topRow.reduce((max, rect) => Math.max(max, rect.bottom), 0);
  const belowAvoid: PlaceRect[] = [];
  for (const found of element.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR)) {
    if (
      found.classList.contains("bear-canvas-node-tool") ||
      found.classList.contains("bear-canvas-link-tool") ||
      found.classList.contains("bear-canvas-multi")
    ) {
      continue;
    }
    const rect = relativeRect(found, canvasRect);
    if (rect !== null) belowAvoid.push(rect);
  }
  return {
    visible: {
      left: SIDE_MARGIN,
      top: topRowBottom,
      right: canvasWidth - SIDE_MARGIN,
      bottom: canvasHeight - bottomInset,
    },
    topRow,
    belowAvoid,
  };
}

export function measureCanvasToolSize(element: HTMLElement): PlaceSize | null {
  const rect = element.getBoundingClientRect();
  const w = rect.width > 0 ? rect.width : element.offsetWidth;
  const h = rect.height > 0 ? rect.height : element.offsetHeight;
  if (w <= 0 || h <= 0) return null;
  return { w, h };
}

export function useCanvasPageToolPlace({
  viewportRef,
  canvasWidth,
  canvasHeight,
  view,
  visibleInsets,
  title,
  far,
  selected,
  selectedNode,
  selectedNoteShape,
  selectedPoint,
  selectedSize,
  selectedLink,
  edges,
  positions,
  sizes,
  related,
  onPlacementChange,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  canvasWidth: number;
  canvasHeight: number;
  view: CanvasView;
  visibleInsets: CanvasInsets;
  title: string;
  far: boolean;
  selected: string | null;
  selectedNode: CanvasDocNode | undefined;
  selectedNoteShape: string | null;
  selectedPoint: CanvasPoint | undefined;
  selectedSize: CanvasSize | undefined;
  selectedLink: string | null;
  edges: readonly CanvasDocEdge[];
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  related?: readonly RelatedConcept[] | undefined;
  onPlacementChange?: (() => void) | undefined;
}): { node: CanvasToolPlaceState; link: CanvasToolPlaceState } {
  const [nodeState, setNodeState] = useState<MeasuredTool | null>(null);
  const [linkState, setLinkState] = useState<MeasuredTool | null>(null);
  const nodeStateRef = useRef<MeasuredTool | null>(null);
  const linkStateRef = useRef<MeasuredTool | null>(null);
  const lastSignatureRef = useRef<string | null>(null);

  const commonKey = `${view.x}|${view.y}|${view.scale}|${canvasWidth}|${canvasHeight}|${visibleInsets.bottom}|${title}`;
  let nodeRect: PlaceRect | null = null;
  if (!far && selected !== null && selectedNode !== undefined && selectedPoint !== undefined) {
    const scale = view.scale;
    const width = (selectedSize?.w ?? selectedNode.width ?? 340) * scale;
    const height = (selectedSize?.h ?? selectedNode.height ?? 80) * scale;
    const left = selectedPoint.x * scale + view.x;
    const top = selectedPoint.y * scale + view.y;
    nodeRect = { left, top, right: left + width, bottom: top + height };
  }
  const relatedKey = (related ?? []).map((item) => `${item.id}:${item.title}`).join(",");
  const nodeContentKey =
    nodeRect === null || selected === null || selectedNode === undefined
      ? null
      : `${selected}:${selectedNode.xuegen.kind}:${selectedNode.xuegen.kind === "note" ? (selectedNoteShape ?? "box") : ""}:${relatedKey}`;
  const nodeKey =
    nodeRect === null || nodeContentKey === null
      ? null
      : `${nodeContentKey}|${nodeRect.left}|${nodeRect.top}|${nodeRect.right}|${nodeRect.bottom}|${commonKey}`;

  let linkMid: { x: number; y: number } | null = null;
  let linkContentKey: string | null = null;
  const linkEdge =
    selectedLink === null
      ? undefined
      : edges.find((entry) => entry.id === selectedLink && entry.xuegen.by !== "flow" && entry.xuegen.by !== "ai");
  if (linkEdge !== undefined) {
    const fromPoint = positions.get(linkEdge.fromNode);
    const toPoint = positions.get(linkEdge.toNode);
    const fromSize = sizes.get(linkEdge.fromNode);
    const toSize = sizes.get(linkEdge.toNode);
    if (fromPoint !== undefined && toPoint !== undefined && fromSize !== undefined && toSize !== undefined) {
      const mid = edgeMidpoint(
        { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h },
        { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h },
      );
      linkMid = { x: mid.x * view.scale + view.x, y: mid.y * view.scale + view.y };
      linkContentKey = `${linkEdge.id}:${linkEdge.label ?? ""}`;
    }
  }
  const linkKey =
    linkMid === null || linkContentKey === null
      ? null
      : `${linkContentKey}|${linkMid.x}|${linkMid.y}|${commonKey}`;

  const nodeRectLeft = nodeRect?.left ?? null;
  const nodeRectTop = nodeRect?.top ?? null;
  const nodeRectRight = nodeRect?.right ?? null;
  const nodeRectBottom = nodeRect?.bottom ?? null;
  const linkMidX = linkMid?.x ?? null;
  const linkMidY = linkMid?.y ?? null;

  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const needsNode = nodeKey !== null && nodeStateRef.current?.key !== nodeKey;
    const needsLink = linkKey !== null && linkStateRef.current?.key !== linkKey;
    if (!needsNode && !needsLink) return;
    const environment = measureCanvasToolEnvironment(element, canvasWidth, canvasHeight, visibleInsets.bottom);
    const canvas = { w: canvasWidth, h: canvasHeight };
    if (
      needsNode &&
      nodeKey !== null &&
      nodeRectLeft !== null &&
      nodeRectTop !== null &&
      nodeRectRight !== null &&
      nodeRectBottom !== null
    ) {
      const toolElement = element.querySelector<HTMLElement>(".bear-canvas-node-tool");
      const size = toolElement === null ? null : measureCanvasToolSize(toolElement);
      if (size !== null) {
        const placement = placeNodeTool({
          card: { left: nodeRectLeft, top: nodeRectTop, right: nodeRectRight, bottom: nodeRectBottom },
          tool: size,
          canvas,
          visible: environment.visible,
          topRow: environment.topRow,
          belowAvoid: environment.belowAvoid,
        });
        const next: MeasuredTool = { key: nodeKey, size, placement };
        nodeStateRef.current = next;
        setNodeState(next);
      }
    }
    if (needsLink && linkKey !== null && linkMidX !== null && linkMidY !== null) {
      const toolElement = element.querySelector<HTMLElement>(".bear-canvas-link-tool");
      const size = toolElement === null ? null : measureCanvasToolSize(toolElement);
      if (size !== null) {
        const placement = placeLinkTool({
          mid: { x: linkMidX, y: linkMidY },
          tool: size,
          canvas,
          visible: environment.visible,
          topRow: environment.topRow,
          belowAvoid: environment.belowAvoid,
        });
        const next: MeasuredTool = { key: linkKey, size, placement };
        linkStateRef.current = next;
        setLinkState(next);
      }
    }
  }, [
    nodeKey,
    linkKey,
    nodeRectLeft,
    nodeRectTop,
    nodeRectRight,
    nodeRectBottom,
    linkMidX,
    linkMidY,
    canvasWidth,
    canvasHeight,
    visibleInsets.bottom,
    viewportRef,
  ]);

  const nodePending = nodeKey !== null && nodeState?.key !== nodeKey;
  const linkPending = linkKey !== null && linkState?.key !== linkKey;
  const nodePlacement = nodeKey !== null && nodeState?.key === nodeKey ? nodeState.placement : null;
  const linkPlacement = linkKey !== null && linkState?.key === linkKey ? linkState.placement : null;
  const signature = [
    nodeKey === null ? "off" : nodePending ? "pending" : nodePlacement === null ? "none" : `${nodePlacement.left},${nodePlacement.top},${nodePlacement.where}`,
    linkKey === null ? "off" : linkPending ? "pending" : linkPlacement === null ? "none" : `${linkPlacement.left},${linkPlacement.top},${linkPlacement.where}`,
  ].join("|");
  useLayoutEffect(() => {
    if (lastSignatureRef.current === signature) return;
    lastSignatureRef.current = signature;
    onPlacementChange?.();
  }, [signature, onPlacementChange]);

  return {
    node: { active: nodeKey !== null, pending: nodePending, placement: nodePending ? null : nodePlacement },
    link: { active: linkKey !== null, pending: linkPending, placement: linkPending ? null : linkPlacement },
  };
}
