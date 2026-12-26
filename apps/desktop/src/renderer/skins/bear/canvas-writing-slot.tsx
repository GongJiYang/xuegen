import type { JSX } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { articleStrings } from "../../core/lesson-article/strings.js";
import { SCROLL } from "../../core/lesson-canvas/layout-scroll.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CARD_WIDTH } from "./canvas-view-parts.js";

export function CanvasWritingSlot({
  point,
  size,
  cardN,
}: {
  point: CanvasPoint;
  size: number;
  cardN: number;
}): JSX.Element {
  return (
    <div
      className="bear-canvas-slot"
      style={{ left: point.x, top: point.y + size + SCROLL.gapY, width: CARD_WIDTH }}
    >
      <section className="bear-node" data-kind="card" data-writing="">
        <header className="bear-node-head">
          {articleStrings.cardLabel(cardN)}
          <span className="bear-spin" aria-hidden="true" />
          {canvasStrings.writing}
        </header>
        <div className="bear-node-sk" />
        <div className="bear-node-sk" />
        <div className="bear-node-sk" data-short="" />
      </section>
    </div>
  );
}
