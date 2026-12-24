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

function curvePath(curve: EdgeCurve): string {
  if (curve.kind === "line") {
    return `M${round1(curve.p0.x)},${round1(curve.p0.y)} L${round1(curve.p3.x)},${round1(curve.p3.y)}`;
  }
  return `M${round1(curve.p0.x)},${round1(curve.p0.y)} C${round1(curve.p1.x)},${round1(curve.p1.y)} ${round1(curve.p2.x)},${round1(curve.p2.y)} ${round1(curve.p3.x)},${round1(curve.p3.y)}`;
}

function overlaps(left: CanvasRect, right: CanvasRect): boolean {
  return (
    left.x < right.x + right.w &&
    left.x + left.w > right.x &&
    left.y < right.y + right.h &&
    left.y + left.h > right.y
  );
}

function borderHit(rect: CanvasRect, center: CanvasPoint, dx: number, dy: number): number | null {
  if (rect.w <= 0 || rect.h <= 0) return null;
  const tx = dx === 0 ? Number.POSITIVE_INFINITY : rect.w / 2 / Math.abs(dx);
  const ty = dy === 0 ? Number.POSITIVE_INFINITY : rect.h / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return Number.isFinite(t) ? t : null;
}

function pointOnCurve(curve: EdgeCurve, t: number): CanvasPoint {
  if (curve.kind === "line") {
    return {
      x: round1(curve.p0.x + (curve.p3.x - curve.p0.x) * t),
      y: round1(curve.p0.y + (curve.p3.y - curve.p0.y) * t),
    };
  }
  const inverse = 1 - t;
  const a = inverse * inverse * inverse;
  const b = 3 * inverse * inverse * t;
  const c = 3 * inverse * t * t;
  const d = t * t * t;
  return {
    x: round1(a * curve.p0.x + b * curve.p1.x + c * curve.p2.x + d * curve.p3.x),
    y: round1(a * curve.p0.y + b * curve.p1.y + c * curve.p2.y + d * curve.p3.y),
  };
}

export function edgePath(from: CanvasRect, to: CanvasRect, fromY?: number): string {
  return curvePath(edgeCurve(from, to, fromY));
}

export function edgeSamples(
  from: CanvasRect,
  to: CanvasRect,
  count: number,
  fromY?: number,
): CanvasPoint[] {
  if (count <= 0) return [];
  const curve = edgeCurve(from, to, fromY);
  if (count === 1) return [pointOnCurve(curve, 0)];
  const samples: CanvasPoint[] = [];
  for (let index = 0; index < count; index += 1) {
    samples.push(pointOnCurve(curve, index / (count - 1)));
  }
  return samples;
}

export function edgeSpotPath(from: CanvasRect, to: CanvasRect): string {
  const curve = edgeCurve(from, to);
  if (curve.kind !== "line") return curvePath(curve);
  if (overlaps(from, to)) return curvePath(curve);
  const dx = curve.p3.x - curve.p0.x;
  const dy = curve.p3.y - curve.p0.y;
  if (dx === 0 && dy === 0) return curvePath(curve);
  const startT = borderHit(from, curve.p0, dx, dy);
  const endT = borderHit(to, curve.p3, -dx, -dy);
  if (startT === null || endT === null) return curvePath(curve);
  const end = 1 - endT;
  if (startT < 0 || end > 1 || startT >= end) return curvePath(curve);
  const sx = curve.p0.x + startT * dx;
  const sy = curve.p0.y + startT * dy;
  const ex = curve.p0.x + end * dx;
  const ey = curve.p0.y + end * dy;
  return `M${round1(sx)},${round1(sy)} L${round1(ex)},${round1(ey)}`;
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
