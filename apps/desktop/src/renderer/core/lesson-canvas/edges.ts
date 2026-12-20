import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasRect } from "./viewport.js";

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

type EdgeCurve =
  | { kind: "cubic"; p0: CanvasPoint; p1: CanvasPoint; p2: CanvasPoint; p3: CanvasPoint }
  | { kind: "line"; p0: CanvasPoint; p3: CanvasPoint };

function edgeCurve(from: CanvasRect, to: CanvasRect, fromY?: number): EdgeCurve {
  if (to.x >= from.x + from.w - 20) {
    const sx = from.x + from.w;
    const sy = fromY ?? from.y + Math.min(from.h / 2, 40);
    const ex = to.x;
    const ey = to.y + 18;
    const dx = Math.max(40, (ex - sx) / 2);
    return {
      kind: "cubic",
      p0: { x: sx, y: sy },
      p1: { x: sx + dx, y: sy },
      p2: { x: ex - dx, y: ey },
      p3: { x: ex, y: ey },
    };
  }
  if (to.y >= from.y + from.h - 10) {
    const sx = from.x + 40;
    const sy = from.y + from.h;
    const ex = to.x + 40;
    const ey = to.y;
    const dy = Math.max(24, (ey - sy) / 2);
    return {
      kind: "cubic",
      p0: { x: sx, y: sy },
      p1: { x: sx, y: sy + dy },
      p2: { x: ex, y: ey - dy },
      p3: { x: ex, y: ey },
    };
  }
  return {
    kind: "line",
    p0: { x: from.x + from.w / 2, y: from.y + from.h / 2 },
    p3: { x: to.x + to.w / 2, y: to.y + to.h / 2 },
  };
}

export function edgePath(from: CanvasRect, to: CanvasRect, fromY?: number): string {
  const curve = edgeCurve(from, to, fromY);
  if (curve.kind === "line") {
    return `M${round1(curve.p0.x)},${round1(curve.p0.y)} L${round1(curve.p3.x)},${round1(curve.p3.y)}`;
  }
  return `M${round1(curve.p0.x)},${round1(curve.p0.y)} C${round1(curve.p1.x)},${round1(curve.p1.y)} ${round1(curve.p2.x)},${round1(curve.p2.y)} ${round1(curve.p3.x)},${round1(curve.p3.y)}`;
}

export function edgeMidpoint(from: CanvasRect, to: CanvasRect, fromY?: number): CanvasPoint {
  const curve = edgeCurve(from, to, fromY);
  if (curve.kind === "line") {
    return {
      x: round1((curve.p0.x + curve.p3.x) / 2),
      y: round1((curve.p0.y + curve.p3.y) / 2),
    };
  }
  return {
    x: round1((curve.p0.x + 3 * curve.p1.x + 3 * curve.p2.x + curve.p3.x) / 8),
    y: round1((curve.p0.y + 3 * curve.p1.y + 3 * curve.p2.y + curve.p3.y) / 8),
  };
}
