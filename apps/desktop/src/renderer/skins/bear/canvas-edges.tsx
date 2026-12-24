import { useMemo, type CSSProperties, type JSX } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { drawEdges } from "./canvas-view-parts.js";

const EMPTY_FRESH: ReadonlySet<string> = new Set();

export interface CanvasEdgesProps {
  edges: readonly CanvasEdgeView[];
  pointOf: (id: string) => CanvasPoint | undefined;
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  selectedLink: string | null;
  onSelectLink?: ((id: string) => void) | undefined;
  freshEdges?: ReadonlySet<string> | undefined;
  flowHits?: boolean | undefined;
}

function linkIdOf(edgeId: string): string {
  return edgeId.startsWith("link:") ? edgeId.slice("link:".length) : edgeId;
}

function linkTags(
  edges: readonly CanvasEdgeView[],
  pointOf: (id: string) => CanvasPoint | undefined,
  sizes: ReadonlyMap<string, CanvasSize>,
  onSelectLink: ((id: string) => void) | undefined,
  freshEdges: ReadonlySet<string>,
  flowHits: boolean,
): JSX.Element[] {
  const out: JSX.Element[] = [];
  for (const edge of edges) {
    if (edge.kind !== "link" || edge.label === "") continue;
    const fromPoint = pointOf(edge.from);
    const toPoint = pointOf(edge.to);
    const fromSize = sizes.get(edge.from);
    const toSize = sizes.get(edge.to);
    if (fromPoint === undefined || toPoint === undefined) continue;
    if (fromSize === undefined || toSize === undefined) continue;
    const mid = edgeMidpoint(
      { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h },
      { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h },
    );
    const style: CSSProperties =
      edge.color === null
        ? { left: mid.x, top: mid.y }
        : ({ left: mid.x, top: mid.y, "--nc": `var(--canvas-${edge.color})` } as CSSProperties);
    if (edge.ai) {
      const linkId = linkIdOf(edge.id);
      out.push(
        <button
          key={`${edge.id}:label`}
          type="button"
          className="bear-canvas-edge-tag bear-canvas-ai-tag"
          data-edge-id={edge.id}
          data-link-id={linkId}
          data-fresh={freshEdges.has(linkId) ? "" : undefined}
          aria-label={canvasStrings.linkTagLabel(edge.label)}
          style={style}
          onClick={(event) => {
            event.stopPropagation();
            onSelectLink?.(linkId);
          }}
        >
          <span className="bear-canvas-ai-star" aria-hidden="true">✦</span>
          {edge.label}
        </button>,
      );
      continue;
    }
    const linkId = linkIdOf(edge.id);
    out.push(
      <span
        key={`${edge.id}:label`}
        className="bear-canvas-edge-tag bear-canvas-edge-label"
        data-edge-id={edge.id}
        style={style}
        tabIndex={flowHits ? 0 : undefined}
        onClick={
          flowHits
            ? (event) => {
                event.stopPropagation();
                onSelectLink?.(linkId);
              }
            : undefined
        }
      >
        {edge.label}
      </span>,
    );
  }
  return out;
}

export function CanvasEdges({
  edges,
  pointOf,
  sizes,
  paragraphTops,
  selectedLink,
  onSelectLink,
  freshEdges = EMPTY_FRESH,
  flowHits = false,
}: CanvasEdgesProps): JSX.Element {
  const paths = useMemo(
    () => drawEdges(edges, pointOf, sizes, paragraphTops, selectedLink, freshEdges, flowHits),
    [edges, pointOf, sizes, paragraphTops, selectedLink, freshEdges, flowHits],
  );
  const tags = useMemo(
    () => linkTags(edges, pointOf, sizes, onSelectLink, freshEdges, flowHits),
    [edges, pointOf, sizes, onSelectLink, freshEdges, flowHits],
  );
  return (
    <>
      <svg className="bear-canvas-edges" aria-hidden="true">
        {paths}
      </svg>
      {tags}
    </>
  );
}
