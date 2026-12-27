import { useMemo, type RefObject } from "react";
import type { CanvasPoint, CanvasState } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { ArticleNote } from "../../core/lesson-article/layout.js";
import type { LessonAsks } from "../../core/lesson-article/use-lesson-asks.js";
import { canvasGraph, type CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { layoutScroll } from "../../core/lesson-canvas/layout-scroll.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { useStableNodes } from "./canvas-node-scope.js";
import { useAskPan } from "./canvas-view-ask-pan.js";
import { useAsksFold, useCanvasAsks, type CanvasAsks, type CanvasAsksFold } from "./canvas-view-asks.js";

export interface CanvasAskModel {
  asks: CanvasAsks;
  allNodes: CanvasNodeView[];
  fold: CanvasAsksFold;
  nodes: CanvasNodeView[];
  positions: ReadonlyMap<string, CanvasPoint>;
  allNodesById: ReadonlyMap<string, CanvasNodeView>;
  nodesById: ReadonlyMap<string, CanvasNodeView>;
  drawnIds: ReadonlySet<string>;
}

export function useCanvasAskModel({
  lessonAsks,
  visible,
  questions,
  viewOnly,
  lessonKey,
  viewportRef,
  scale,
  state,
  sizes,
  paragraphTops,
  paragraphBottoms,
  live,
}: {
  lessonAsks: LessonAsks;
  visible: readonly ArticleCard[];
  questions: readonly ArticleNote[];
  viewOnly: boolean;
  lessonKey: string | null;
  viewportRef: RefObject<HTMLElement | null>;
  scale: number;
  state: CanvasState;
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  paragraphBottoms: ReadonlyMap<string, readonly number[]>;
  live: LiveView;
}): CanvasAskModel {
  const asks = useCanvasAsks({
    asks: lessonAsks,
    visible,
    questions,
    viewOnly,
    lessonKey,
    viewportRef,
    scale,
  });
  const graph = useMemo(
    () =>
      canvasGraph({
        cards: visible,
        asksOf: (card) => lessonAsks.notesOf(card),
        questions,
        state,
        root: null,
        open: asks.openEntries,
      }),
    [visible, questions, lessonAsks, state, asks.openEntries],
  );
  const allNodes = useStableNodes(graph.nodes);
  const fold = useAsksFold({
    nodes: allNodes,
    edges: graph.edges,
    state,
    expanded: asks.expandedTarget,
    overlay: asks.overlay,
    cards: visible,
  });
  const nodes = fold.nodes;
  const positions = useMemo(
    () =>
      layoutScroll({
        nodes,
        edges: fold.edges,
        sizes,
        paragraphTops,
        paragraphBottoms,
        pinned: state.positions,
        overlayIds: fold.overlayIds,
      }),
    [nodes, fold.edges, sizes, paragraphTops, paragraphBottoms, state.positions, fold.overlayIds],
  );
  const allNodesById = useMemo(() => new Map(allNodes.map((node) => [node.id, node])), [allNodes]);
  const nodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const drawnIds = useMemo(() => new Set(nodes.map((node) => node.id)), [nodes]);
  useAskPan({
    expanded: asks.expanded,
    overlay: asks.overlay,
    expandedIds: fold.expandedIds,
    positions,
    sizes,
    live,
    viewportRef,
  });
  return { asks, allNodes, fold, nodes, positions, allNodesById, nodesById, drawnIds };
}
