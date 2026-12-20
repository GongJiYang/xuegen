import {
  memo,
  useEffect,
  useRef,
  type CSSProperties,
  type JSX,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { NodeArticle } from "../../core/lesson-article/use-article.js";
import { edgePath } from "../../core/lesson-canvas/edges.js";
import type { CanvasEdgeView, CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasRect } from "../../core/lesson-canvas/viewport.js";
import { AskNode, CardNode, NoteNode, QuestionNode } from "./canvas-nodes.js";

export const CARD_WIDTH = 640;
export const NODE_WIDTH = 340;
export const PILL_WIDTH = 220;
export const FIT_WIDTH = CARD_WIDTH + 64 + NODE_WIDTH;

export function viewportSize(element: HTMLElement | null): CanvasSize {
  return { w: element?.clientWidth ?? 0, h: element?.clientHeight ?? 0 };
}

export function parseOpenKey(key: string): { n: number; paragraph: number } | null {
  const [nText, paragraphText] = key.split(":");
  const n = Number(nText);
  const paragraph = Number(paragraphText);
  if (!Number.isFinite(n) || !Number.isFinite(paragraph)) return null;
  return { n, paragraph };
}

export function nodeWidth(node: CanvasNodeView): number {
  if (node.kind === "card") return CARD_WIDTH;
  if (node.kind === "note" && node.note.shape === "pill") return PILL_WIDTH;
  return NODE_WIDTH;
}

export function nextFrame(callback: () => void): () => void {
  if (typeof requestAnimationFrame === "function") {
    const frame = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(frame);
  }
  const timer = setTimeout(callback, 0);
  return () => clearTimeout(timer);
}

export function capturePointer(event: ReactPointerEvent<HTMLDivElement>): void {
  const element = event.currentTarget;
  if (typeof element.setPointerCapture === "function") element.setPointerCapture(event.pointerId);
}

export function releasePointer(event: ReactPointerEvent<HTMLDivElement>): void {
  const element = event.currentTarget;
  if (typeof element.releasePointerCapture === "function") element.releasePointerCapture(event.pointerId);
}

export const NodeSlot = memo(function NodeSlot({
  id,
  left,
  top,
  width,
  hidden,
  flash,
  selected,
  onMeasure,
  onClick,
  children,
}: {
  id: string;
  left: number;
  top: number;
  width: number;
  hidden: boolean;
  flash?: boolean | undefined;
  selected: boolean;
  onMeasure: (id: string, element: HTMLElement) => void;
  onClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    onMeasure(id, element);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => onMeasure(id, element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [id, onMeasure]);
  return (
    <div
      className="bear-canvas-slot"
      ref={ref}
      style={{ left, top, width, visibility: hidden ? "hidden" : undefined }}
      data-node-slot={id}
      data-flash={flash ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onClick={onClick}
    >
      {children}
    </div>
  );
});

export function drawEdges(
  edges: readonly CanvasEdgeView[],
  pointOf: (id: string) => CanvasPoint | undefined,
  sizes: ReadonlyMap<string, CanvasSize>,
  paragraphTops: ReadonlyMap<string, readonly number[]>,
): JSX.Element[] {
  const out: JSX.Element[] = [];
  for (const edge of edges) {
    if (edge.kind === "seq" || edge.kind === "root") continue;
    const fromPoint = pointOf(edge.from);
    const toPoint = pointOf(edge.to);
    const fromSize = sizes.get(edge.from);
    const toSize = sizes.get(edge.to);
    if (fromPoint === undefined || toPoint === undefined) continue;
    if (fromSize === undefined || toSize === undefined) continue;
    const from: CanvasRect = { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h };
    const to: CanvasRect = { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h };
    const fromY =
      edge.paragraph === null
        ? undefined
        : fromPoint.y + (paragraphTops.get(edge.from)?.[edge.paragraph] ?? 0) + 14;
    const style =
      edge.color === null
        ? undefined
        : ({ "--nc": `var(--canvas-${edge.color})` } as CSSProperties);
    out.push(
      <path
        key={edge.id}
        className="bear-canvas-edge"
        data-kind={edge.kind}
        d={edgePath(from, to, fromY)}
        style={style}
      />,
    );
    if (edge.kind === "link" && edge.label !== "") {
      const x = (from.x + from.w / 2 + to.x + to.w / 2) / 2;
      const y = (from.y + from.h / 2 + to.y + to.h / 2) / 2;
      out.push(
        <text key={`${edge.id}:label`} className="bear-canvas-edge-label" x={x} y={y} textAnchor="middle">
          {edge.label}
        </text>,
      );
    }
  }
  return out;
}

export const CanvasNodeContent = memo(function CanvasNodeContent({
  article,
  node,
  card,
  selected,
  color,
  onAsk,
  onClose,
  onEditNote,
  onRemove,
}: {
  article: NodeArticle | undefined;
  node: CanvasNodeView;
  card: ArticleCard | undefined;
  selected: boolean;
  color: CanvasEdgeView["color"];
  onAsk: (card: ArticleCard, paragraph: number) => void;
  onClose: (cardN: number, paragraph: number) => void;
  onEditNote: (id: string, text: string) => void;
  onRemove: (id: string) => void;
}): JSX.Element | null {
  switch (node.kind) {
    case "card":
      if (article === undefined) return null;
      return (
        <CardNode
          article={article}
          card={node.card}
          selected={selected}
          color={color}
          onAsk={(paragraph) => onAsk(node.card, paragraph)}
        />
      );
    case "ask":
      if (article === undefined || card === undefined) return null;
      return (
        <AskNode
          article={article}
          card={card}
          paragraph={node.paragraph}
          notes={node.asks}
          selected={selected}
          color={color}
          onClose={() => onClose(card.card.n, node.paragraph)}
        />
      );
    case "question":
      return <QuestionNode note={node.note} cardN={node.note.cardN} selected={selected} color={color} />;
    case "note":
      return (
        <NoteNode
          note={node.note}
          selected={selected}
          color={color}
          onText={(text) => onEditNote(node.id, text)}
          onRemove={() => onRemove(node.id)}
        />
      );
    case "root":
      return null;
  }
});

export function dragWorldPoint(from: CanvasPoint, dx: number, dy: number, scale: number): CanvasPoint {
  return { x: from.x + dx / scale, y: from.y + dy / scale };
}
