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
import type { CardAskCounts } from "../../core/lesson-canvas/asks-fold.js";
import type { CanvasEdgeView, CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import type { CanvasRect } from "../../core/lesson-canvas/viewport.js";
import { AskNode, CardNode, NoteNode, QuestionNode } from "./canvas-nodes.js";

export const CARD_WIDTH = 640;
export const NODE_WIDTH = 340;
export const PILL_WIDTH = 220;
const HANDLE_SIDES = ["top", "right", "bottom", "left"] as const;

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

export function openEntries(open: ReadonlySet<string>): { n: number; paragraph: number }[] {
  const out: { n: number; paragraph: number }[] = [];
  for (const key of open) {
    const entry = parseOpenKey(key);
    if (entry !== null) out.push(entry);
  }
  return out;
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
  maxWidth,
  hidden,
  flash,
  selected,
  moving,
  far,
  zIndex,
  overlay,
  onMeasure,
  onClick,
  children,
}: {
  id: string;
  left: number;
  top: number;
  width: number | "fit-content";
  maxWidth?: number | undefined;
  hidden: boolean;
  flash?: boolean | undefined;
  selected: boolean;
  moving?: boolean | undefined;
  far?: boolean | undefined;
  zIndex?: number | undefined;
  overlay?: boolean | undefined;
  onMeasure: (id: string, element: HTMLElement) => void;
  onClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  children: ReactNode;
}): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (far === true && !hidden) return;
    onMeasure(id, element);
    if (far === true) return;
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => onMeasure(id, element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [id, onMeasure, far, hidden]);
  return (
    <div
      className={moving ? "bear-canvas-slot is-moving" : "bear-canvas-slot"}
      ref={ref}
      style={{
        left,
        top,
        width,
        ...(maxWidth === undefined ? {} : { maxWidth }),
        visibility: hidden ? "hidden" : undefined,
        ...(zIndex === undefined ? {} : { zIndex }),
      }}
      data-node-slot={id}
      data-flash={flash ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-move={moving ? "" : undefined}
      data-overlay={overlay === true ? "" : undefined}
      onClick={onClick}
    >
      {children}
      {id !== "root" &&
        HANDLE_SIDES.map((side) => (
          <span
            key={side}
            className="bear-canvas-handle"
            data-side={side}
            aria-label={canvasStrings.linkHandle}
          />
        ))}
    </div>
  );
});

export function drawEdges(
  edges: readonly CanvasEdgeView[],
  pointOf: (id: string) => CanvasPoint | undefined,
  sizes: ReadonlyMap<string, CanvasSize>,
  paragraphTops: ReadonlyMap<string, readonly number[]>,
  selectedLink: string | null = null,
  freshEdges: ReadonlySet<string> = new Set(),
  flowHits = false,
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
    const fromOffset = fromY === undefined ? undefined : fromY - fromPoint.y;
    const style =
      edge.color === null
        ? undefined
        : ({ "--nc": `var(--canvas-${edge.color})` } as CSSProperties);
    const d = edgePath(from, to, fromY);
    const linkId = edge.id.startsWith("link:") ? edge.id.slice("link:".length) : null;
    const hitId = linkId ?? (flowHits && edge.kind === "flow" ? edge.id : null);
    out.push(
      <path
        key={edge.id}
        className="bear-canvas-edge"
        data-kind={edge.kind}
        data-edge-id={edge.id}
        data-edge-from={edge.from}
        data-edge-to={edge.to}
        data-from-offset={fromOffset}
        data-link-id={hitId ?? undefined}
        data-ai={edge.ai ? "" : undefined}
        data-selected={hitId !== null && selectedLink === hitId ? "" : undefined}
        data-fresh={linkId !== null && freshEdges.has(linkId) ? "" : undefined}
        d={d}
        style={style}
      />,
    );
    if (hitId !== null) {
      out.push(
        <path
          key={`${edge.id}:hit`}
          className="bear-canvas-edge-hit"
          data-edge-id={edge.id}
          data-edge-from={edge.from}
          data-edge-to={edge.to}
          data-from-offset={fromOffset}
          data-link-id={hitId}
          d={d}
        />,
      );
    }
  }
  out.push(<path key="preview" className="bear-canvas-edge" data-kind="preview" d="" />);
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
  viewOnly = false,
  askCounts,
  expandedAsk = null,
  expandedSection = false,
  onToggleAsk,
  onToggleSection,
}: {
  article: NodeArticle | undefined;
  node: CanvasNodeView;
  card: ArticleCard | undefined;
  selected: boolean;
  color: CanvasEdgeView["color"];
  onAsk: (card: ArticleCard, paragraph: number) => void;
  onClose?: ((cardN: number, paragraph: number) => void) | undefined;
  onEditNote: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  viewOnly?: boolean | undefined;
  askCounts?: CardAskCounts | undefined;
  expandedAsk?: number | null | undefined;
  expandedSection?: boolean | undefined;
  onToggleAsk?: ((card: ArticleCard, paragraph: number) => void) | undefined;
  onToggleSection?: ((card: ArticleCard) => void) | undefined;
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
          paragraphAsks={askCounts?.paragraphs}
          sectionAsks={askCounts?.section}
          expandedParagraph={expandedAsk}
          sectionExpanded={expandedSection}
          onToggleAsk={
            onToggleAsk === undefined
              ? undefined
              : (paragraph) => onToggleAsk(node.card, paragraph)
          }
          onToggleSection={
            onToggleSection === undefined ? undefined : () => onToggleSection(node.card)
          }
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
          onClose={() => onClose?.(card.card.n, node.paragraph)}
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
          viewOnly={viewOnly}
        />
      );
    case "root":
      return null;
  }
});

export function dragWorldPoint(from: CanvasPoint, dx: number, dy: number, scale: number): CanvasPoint {
  return { x: from.x + dx / scale, y: from.y + dy / scale };
}
