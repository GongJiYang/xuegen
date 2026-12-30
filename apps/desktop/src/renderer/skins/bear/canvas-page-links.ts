import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { reveal } from "../../core/lesson-canvas/viewport.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { expandFoldForNodePatch } from "@shared/canvas-fold.js";
import { aiLinksByNode, type AiLinkInfo, type WhyBadgeRect } from "../../core/canvas/link-view.js";
import { getLinkArrivals, subscribeLink } from "../../core/canvas/link-store.js";
import { viewportSize } from "./canvas-view-parts.js";
import { undoToastStep } from "./canvas-page-undo.js";

const EMPTY_FRESH: ReadonlySet<string> = new Set();

export function useCanvasPageLinkReload(canvasId: string, reload: () => Promise<CanvasDoc | null>): ReadonlySet<string> {
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);
  const [fresh, setFresh] = useState<{ canvasId: string; edges: ReadonlySet<string> }>(() => ({
    canvasId,
    edges: new Set(),
  }));
  useEffect(() => {
    const seen = new Map<string, number>();
    for (const arrival of getLinkArrivals()) {
      seen.set(`${arrival.canvasId}\u0000${arrival.edgeId}`, arrival.seq);
    }
    return subscribeLink(() => {
      const added: string[] = [];
      for (const arrival of getLinkArrivals()) {
        const key = `${arrival.canvasId}\u0000${arrival.edgeId}`;
        if (seen.get(key) === arrival.seq) continue;
        seen.set(key, arrival.seq);
        if (arrival.canvasId !== canvasId) continue;
        reloadRef.current();
        added.push(arrival.edgeId);
      }
      if (added.length === 0) return;
      setFresh((previous) => {
        const next = new Set(previous.canvasId === canvasId ? previous.edges : []);
        for (const id of added) next.add(id);
        return { canvasId, edges: next };
      });
    });
  }, [canvasId]);
  return fresh.canvasId === canvasId ? fresh.edges : EMPTY_FRESH;
}

export interface CanvasPageLinks {
  aiLinks: ReadonlyMap<string, AiLinkInfo>;
  freshEdges: ReadonlySet<string>;
  linkOrigin: string | null;
  linkBadge: WhyBadgeRect | null;
  selectLink: (id: string | null, originNodeId?: string | null) => void;
  removeLink: (id: string) => void;
  revealLinkNode: (id: string) => void;
}

export function useCanvasPageLinks({
  canvasId,
  doc,
  sizes,
  viewportRef,
  live,
  setView,
  visibleInsets,
  setSelected,
  setSelectedLink,
  apply,
  applyStep,
  undoStep,
  showToast,
  clearToast,
  reload,
  viewOnly = false,
}: {
  canvasId: string;
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  viewportRef: RefObject<HTMLDivElement | null>;
  live: LiveView;
  setView: (view: CanvasView) => void;
  visibleInsets: CanvasInsets;
  setSelected: (id: string | null) => void;
  setSelectedLink: (id: string | null) => void;
  apply: CanvasDocStore["apply"];
  applyStep: CanvasDocStore["applyStep"];
  undoStep: CanvasDocStore["undoStep"];
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  reload: () => Promise<CanvasDoc | null>;
  viewOnly?: boolean | undefined;
}): CanvasPageLinks {
  const freshEdges = useCanvasPageLinkReload(canvasId, reload);
  const aiLinks = useMemo(() => aiLinksByNode(doc), [doc]);
  const [linkOrigin, setLinkOrigin] = useState<string | null>(null);
  const [linkBadge, setLinkBadge] = useState<WhyBadgeRect | null>(null);
  const selectLink = useCallback(
    (id: string | null, originNodeId: string | null = null): void => {
      if (viewOnly && id !== null) return;
      setSelectedLink(id);
      setLinkOrigin(originNodeId);
      if (id === null || originNodeId === null) {
        setLinkBadge(null);
        return;
      }
      const slot = viewportRef.current?.querySelector<HTMLElement>(
        `[data-node-slot="${originNodeId}"]`,
      );
      const badge = slot?.querySelector<HTMLElement>(".bear-card-link");
      const scale = live.get().scale;
      if (slot === null || slot === undefined || badge === null || badge === undefined || scale <= 0) {
        setLinkBadge(null);
        return;
      }
      const slotRect = slot.getBoundingClientRect();
      const badgeRect = badge.getBoundingClientRect();
      setLinkBadge({
        left: (badgeRect.left - slotRect.left) / scale,
        top: (badgeRect.top - slotRect.top) / scale,
        right: (badgeRect.right - slotRect.left) / scale,
        bottom: (badgeRect.bottom - slotRect.top) / scale,
      });
    },
    [setSelectedLink, viewportRef, live, viewOnly],
  );
  const docRef = useRef(doc);
  const sizesRef = useRef(sizes);
  const insetsRef = useRef(visibleInsets);
  const applyRef = useRef(apply);
  const applyStepRef = useRef(applyStep);
  const undoStepRef = useRef(undoStep);
  const showToastRef = useRef(showToast);
  const clearToastRef = useRef(clearToast);
  useEffect(() => {
    docRef.current = doc;
    sizesRef.current = sizes;
    insetsRef.current = visibleInsets;
    applyRef.current = apply;
    applyStepRef.current = applyStep;
    undoStepRef.current = undoStep;
    showToastRef.current = showToast;
    clearToastRef.current = clearToast;
  }, [doc, sizes, visibleInsets, apply, applyStep, undoStep, showToast, clearToast]);
  const removeLink = useCallback(
    (id: string): void => {
      const edge = docRef.current.edges.find((entry) => entry.id === id);
      if (edge === undefined || edge.xuegen.by !== "ai") return;
      const stepId = applyStepRef.current({ removeEdges: [id] }, "link");
      selectLink(null);
      showToastRef.current(canvasStrings.linkRemoved, () => {
        undoToastStep({
          undoStep: undoStepRef.current,
          stepId,
          showToast: showToastRef.current,
          clearToast: clearToastRef.current,
        });
      });
    },
    [selectLink],
  );
  const revealLinkNode = useCallback(
    (id: string): void => {
      const node = docRef.current.nodes.find((entry) => entry.id === id);
      if (node === undefined) return;
      const expand = expandFoldForNodePatch(docRef.current, id);
      if (expand !== null) applyRef.current(expand);
      const viewport = viewportSize(viewportRef.current);
      const size = sizesRef.current.get(id);
      if (viewport.w > 0 && viewport.h > 0) {
        const rect = { x: node.x, y: node.y, w: node.width, h: size?.h ?? node.height };
        setView(reveal(live.get(), rect, viewport, insetsRef.current));
      }
      setSelected(id);
    },
    [viewportRef, live, setView, setSelected],
  );
  return { aiLinks, freshEdges, linkOrigin, linkBadge, selectLink, removeLink, revealLinkNode };
}
