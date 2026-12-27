import type { JSX } from "react";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { nodeArticleFor } from "./canvas-node-scope.js";
import type { CanvasPointer } from "./canvas-view-drag.js";
import type { CanvasActions } from "./canvas-view-hooks.js";
import { CanvasNodeContent, NodeSlot, nodeWidth } from "./canvas-view-parts.js";
import type { CanvasAsks, CanvasAsksFold } from "./canvas-view-asks.js";

export function CanvasNodeLayer({
  nodes,
  fold,
  asks,
  actions,
  pointer,
  cardById,
  nodeArticles,
  colors,
  sizes,
  selected,
  flash,
  measure,
  viewOnly,
}: {
  nodes: readonly CanvasNodeView[];
  fold: CanvasAsksFold;
  asks: CanvasAsks;
  actions: CanvasActions;
  pointer: CanvasPointer;
  cardById: ReadonlyMap<string, ArticleCard>;
  nodeArticles: ReadonlyMap<string, NodeArticle>;
  colors: Readonly<Record<string, CanvasColor>>;
  sizes: ReadonlyMap<string, CanvasSize>;
  selected: string | null;
  flash: string | null;
  measure: (id: string, element: HTMLElement) => void;
  viewOnly: boolean;
}): JSX.Element {
  const overlayIds = new Set(fold.overlayIds);
  return (
    <>
      {nodes.map((node) => {
        const point = pointer.pointOf(node.id);
        if (point === undefined) return null;
        const size = sizes.get(node.id);
        const scopedArticle = nodeArticleFor(node, nodeArticles);
        const cardN = node.kind === "card" ? node.card.card.n : null;
        const expandedTarget = asks.expandedTarget;
        return (
          <NodeSlot
            key={node.id}
            id={node.id}
            left={point.x}
            top={point.y}
            width={nodeWidth(node)}
            hidden={size === undefined}
            flash={flash === node.id}
            selected={selected === node.id}
            overlay={overlayIds.has(node.id)}
            onMeasure={measure}
            onClick={actions.onSlotClick}
          >
            <CanvasNodeContent
              article={scopedArticle}
              node={node}
              card={node.kind === "ask" ? cardById.get(node.cardId) : undefined}
              selected={selected === node.id}
              color={colors[node.id] ?? null}
              onAsk={actions.openAsk}
              onClose={node.kind === "ask" ? actions.closeAsk : undefined}
              onEditNote={actions.onEditNote}
              onRemove={actions.onRemove}
              viewOnly={viewOnly}
              askCounts={cardN === null ? undefined : fold.cardCounts.get(cardN)}
              expandedAsk={
                cardN !== null && expandedTarget?.kind === "ask" && expandedTarget.cardN === cardN
                  ? expandedTarget.paragraph
                  : null
              }
              expandedSection={
                cardN !== null &&
                expandedTarget?.kind === "section" &&
                expandedTarget.cardN === cardN
              }
              onToggleAsk={asks.toggleAsk}
              onToggleSection={asks.toggleSection}
            />
          </NodeSlot>
        );
      })}
    </>
  );
}
