import type { CanvasRect } from "./viewport.js";

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function edgePath(from: CanvasRect, to: CanvasRect, fromY?: number): string {
  if (to.x >= from.x + from.w - 20) {
    const sx = from.x + from.w;
    const sy = fromY ?? from.y + Math.min(from.h / 2, 40);
    const ex = to.x;
    const ey = to.y + 18;
    const dx = Math.max(40, (ex - sx) / 2);
    return `M${round1(sx)},${round1(sy)} C${round1(sx + dx)},${round1(sy)} ${round1(ex - dx)},${round1(ey)} ${round1(ex)},${round1(ey)}`;
  }
  if (to.y >= from.y + from.h - 10) {
    const sx = from.x + 40;
    const sy = from.y + from.h;
    const ex = to.x + 40;
    const ey = to.y;
    const dy = Math.max(24, (ey - sy) / 2);
    return `M${round1(sx)},${round1(sy)} C${round1(sx)},${round1(sy + dy)} ${round1(ex)},${round1(ey - dy)} ${round1(ex)},${round1(ey)}`;
  }
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  const tx = to.x + to.w / 2;
  const ty = to.y + to.h / 2;
  return `M${round1(cx)},${round1(cy)} L${round1(tx)},${round1(ty)}`;
}
