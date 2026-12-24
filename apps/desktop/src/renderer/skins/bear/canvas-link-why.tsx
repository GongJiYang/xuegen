import { useLayoutEffect, useRef, useState, type JSX } from "react";
import type { CanvasDocEdge, CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasInsets } from "../../core/lesson-canvas/viewport.js";
import { cardTitleForAsk } from "../../core/canvas/ask-view.js";
import {
  aiLinkOther,
  truncateLinkTitle,
  whyAnchor,
  whyMidPlace,
  type WhyAnchorTarget,
} from "../../core/canvas/link-view.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { Markdown } from "./content.js";

const WHY_WIDTH = 320;

export function CanvasLinkWhy({
  edge,
  originNodeId,
  otherNode,
  anchor,
  viewport,
  insets,
  onGo,
  onRemove,
}: {
  edge: CanvasDocEdge;
  originNodeId: string | null;
  otherNode: CanvasDocNode | undefined;
  anchor: WhyAnchorTarget;
  viewport: { w: number; h: number };
  insets: CanvasInsets;
  onGo: (nodeId: string) => void;
  onRemove: (edgeId: string) => void;
}): JSX.Element {
  const ref = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);
  const [choice, setChoice] = useState<{ edgeId: string; kind: number } | null>(null);
  const why = typeof edge.xuegen.why === "string" ? edge.xuegen.why : "";
  const otherId = aiLinkOther(edge, originNodeId);
  const fullTitle = otherNode === undefined ? "" : (cardTitleForAsk(otherNode) ?? "");
  const shortTitle = truncateLinkTitle(fullTitle);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = (): void => setHeight(element.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [edge.id, edge.label, why, fullTitle]);
  const midPlacement =
    "mid" in anchor && anchor.avoid !== undefined
      ? whyMidPlace({
          mid: anchor.mid,
          size: { w: WHY_WIDTH, h: height },
          viewport,
          insets,
          avoid: anchor.avoid,
          ...(height > 0 && choice !== null && choice.edgeId === edge.id ? { keep: choice.kind } : {}),
        })
      : null;
  const placementKind = midPlacement?.kind ?? null;
  if (
    placementKind !== null &&
    height > 0 &&
    (choice === null || choice.edgeId !== edge.id || choice.kind !== placementKind)
  ) {
    setChoice({ edgeId: edge.id, kind: placementKind });
  }
  const position =
    midPlacement === null
      ? whyAnchor({ ...anchor, size: { w: WHY_WIDTH, h: height }, viewport, insets })
      : { left: midPlacement.left, top: midPlacement.top };
  return (
    <div
      ref={ref}
      className="bear-pop bear-canvas-float bear-canvas-why"
      role="dialog"
      aria-label={canvasStrings.linkWhyTitle}
      style={{ left: position.left, top: position.top }}
    >
      <p className="bear-canvas-why-head">
        <span className="bear-canvas-why-star" aria-hidden="true">✦</span> {edge.label}
      </p>
      <div className="bear-canvas-why-body">
        <Markdown markdown={why} />
      </div>
      <div className="bear-canvas-why-actions">
        <button
          type="button"
          className="bear-btn bear-btn-secondary bear-canvas-why-go"
          title={fullTitle}
          aria-label={canvasStrings.linkGo(shortTitle)}
          onClick={() => onGo(otherId)}
        >
          <span className="bear-canvas-why-go-prefix">{canvasStrings.linkGoPrefix}</span>
          <span className="bear-canvas-why-go-title">{shortTitle}</span>
          <span className="bear-canvas-why-go-suffix">{canvasStrings.linkGoSuffix}</span>
        </button>
        <button
          type="button"
          className="bear-btn bear-btn-ghost"
          onClick={() => onRemove(edge.id)}
        >
          {canvasStrings.linkWhyRemove}
        </button>
      </div>
    </div>
  );
}
