import { useEffect, useRef } from "react";
import type { CanvasDoc, CanvasDocNode, CanvasNodePatch } from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { lessonCardOf, sectionCards } from "../../core/canvas/teach-view.js";

const HEIGHT_TOLERANCE = 8;
const CARD_GAP_Y = 48;

function rectsOverlap(
  left: { x: number; y: number; w: number; h: number },
  right: { x: number; y: number; w: number; h: number },
): boolean {
  return (
    left.x < right.x + right.w &&
    left.x + left.w > right.x &&
    left.y < right.y + right.h &&
    left.y + left.h > right.y
  );
}

export function pageLayoutSizes(
  far: boolean,
  measured: ReadonlyMap<string, CanvasSize>,
  nodes: readonly CanvasDocNode[],
): ReadonlyMap<string, CanvasSize> {
  if (!far) return measured;
  const next = new Map(measured);
  for (const node of nodes) {
    if (!next.has(node.id)) next.set(node.id, { w: node.width, h: node.height });
  }
  return next;
}

export function useCanvasPageCardHeight({
  doc,
  sizes,
  apply,
  far,
}: {
  doc: CanvasDoc;
  sizes: ReadonlyMap<string, CanvasSize>;
  apply: CanvasDocStore["apply"];
  far: boolean;
}): void {
  const adjustedRef = useRef(new Set<string>());

  useEffect(() => {
    if (far) return;
    const patches = new Map<string, CanvasNodePatch>();
    for (const node of doc.nodes) {
      if (node.xuegen.kind !== "card" && node.xuegen.kind !== "material") continue;
      if (adjustedRef.current.has(node.id)) continue;
      const size = sizes.get(node.id);
      if (size === undefined) continue;
      adjustedRef.current.add(node.id);
      const height = Math.round(size.h);
      if (Math.abs(height - node.height) < HEIGHT_TOLERANCE) continue;
      patches.set(node.id, { id: node.id, height });
    }
    for (const node of doc.nodes) {
      const current = patches.get(node.id);
      if (current === undefined) continue;
      const data = lessonCardOf(node);
      if (data === null) continue;
      const height = typeof current.height === "number" ? current.height : node.height;
      const nextNode = sectionCards(doc, data.source.material, data.source.section).find((entry) => {
        const other = lessonCardOf(entry);
        return other !== null && other.card.n > data.card.n;
      });
      if (nextNode === undefined) continue;
      if (nextNode.xuegen.moved === true) continue;
      const nextData = lessonCardOf(nextNode);
      if (nextData === null) continue;
      if (Math.floor((data.card.n - 1) / 3) !== Math.floor((nextData.card.n - 1) / 3)) continue;
      const cardRect = { x: node.x, y: node.y, w: node.width, h: height };
      const nextRect = { x: nextNode.x, y: nextNode.y, w: nextNode.width, h: nextNode.height };
      if (!rectsOverlap(cardRect, nextRect)) continue;
      const nextY = Math.round(node.y + height + CARD_GAP_Y);
      const existing = patches.get(nextNode.id);
      patches.set(nextNode.id, { ...(existing ?? { id: nextNode.id }), y: nextY });
    }
    if (patches.size === 0) return;
    apply({ setNodes: [...patches.values()] });
  }, [doc, sizes, apply, far]);
}
