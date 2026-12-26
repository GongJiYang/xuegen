export const ENDING_BOTTOM_GAP = 16;
export const ASK_DOCK_MIN_HEIGHT = 160;
export const ASK_DOCK_GAP = 8;

export function endingMaxHeight(composerTop: number, top: number, waiting: boolean): number {
  const base = composerTop - top - ENDING_BOTTOM_GAP;
  if (!waiting) return base;
  return Math.max(0, base - ASK_DOCK_MIN_HEIGHT - ASK_DOCK_GAP);
}
