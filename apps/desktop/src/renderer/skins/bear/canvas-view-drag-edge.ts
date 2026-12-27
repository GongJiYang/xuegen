import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { edgeMidpoint, edgePath } from "../../core/lesson-canvas/edges.js";

export function requestFrame(callback: FrameRequestCallback): number {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(callback);
  return setTimeout(() => callback(performance.now()), 0) as unknown as number;
}

export function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  else clearTimeout(id);
}

export function slotRect(
  root: HTMLElement,
  id: string,
  point: CanvasPoint,
): { x: number; y: number; w: number; h: number } | null {
  const slot = root.querySelector<HTMLElement>(`[data-node-slot="${id}"]`);
  if (slot === null) return null;
  const node = slot.querySelector<HTMLElement>(".bear-node") ?? slot;
  return { x: point.x, y: point.y, w: node.offsetWidth, h: node.offsetHeight };
}

export function updateConnectedEdges(root: HTMLElement, id: string, point: CanvasPoint, pointOf: (id: string) => CanvasPoint | undefined): void {
  const paths = root.querySelectorAll<SVGPathElement>(".bear-canvas-edge[data-edge-id], .bear-canvas-edge-hit[data-edge-id]");
  const tags = root.querySelectorAll<HTMLElement>(".bear-canvas-edge-tag[data-edge-id]");
  for (const path of paths) {
    const from = path.dataset.edgeFrom;
    const to = path.dataset.edgeTo;
    if (from === undefined || to === undefined) continue;
    if (from !== id && to !== id) continue;
    const fromPoint = from === id ? point : pointOf(from);
    const toPoint = to === id ? point : pointOf(to);
    if (fromPoint === undefined || toPoint === undefined) continue;
    const fromRect = slotRect(root, from, fromPoint);
    const toRect = slotRect(root, to, toPoint);
    if (fromRect === null || toRect === null) continue;
    const offset = path.dataset.fromOffset;
    const fromY = offset === undefined ? undefined : fromPoint.y + Number(offset);
    const d = edgePath(fromRect, toRect, fromY);
    path.setAttribute("d", d);
    if (path.dataset.linkId === undefined) continue;
    for (const tag of tags) {
      if (tag.dataset.edgeId !== path.dataset.edgeId) continue;
      const mid = edgeMidpoint(fromRect, toRect, fromY);
      tag.style.left = `${mid.x}px`;
      tag.style.top = `${mid.y}px`;
    }
  }
}

export function releaseCapture(element: HTMLElement, pointerId: number): void {
  if (typeof element.releasePointerCapture !== "function") return;
  try {
    element.releasePointerCapture(pointerId);
  } catch {
    return;
  }
}

