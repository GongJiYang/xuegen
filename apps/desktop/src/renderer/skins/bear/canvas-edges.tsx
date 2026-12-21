import { useMemo, type CSSProperties, type JSX } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { drawEdges } from "./canvas-view-parts.js";

export interface CanvasEdgesProps {
  edges: readonly CanvasEdgeView[];
  pointOf: (id: string) => CanvasPoint | undefined;
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  selectedLink: string | null;
}

function linkTags(
  edges: readonly CanvasEdgeView[],
  pointOf: (id: string) => CanvasPoint | undefined,
  sizes: ReadonlyMap<string, CanvasSize>,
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
    out.push(
      <span
        key={`${edge.id}:label`}
        className="bear-canvas-edge-tag bear-canvas-edge-label"
        data-edge-id={edge.id}
        style={style}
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
}: CanvasEdgesProps): JSX.Element {
  const paths = useMemo(
    () => drawEdges(edges, pointOf, sizes, paragraphTops, selectedLink),
    [edges, pointOf, sizes, paragraphTops, selectedLink],
  );
  const tags = useMemo(() => linkTags(edges, pointOf, sizes), [edges, pointOf, sizes]);
  return (
    <>
      <svg className="bear-canvas-edges" aria-hidden="true">
        {paths}
      </svg>
      {tags}
    </>
  );
}
