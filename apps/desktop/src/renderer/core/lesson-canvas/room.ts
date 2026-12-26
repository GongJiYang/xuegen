export interface CanvasRoom {
  narrow: boolean;
  inset: number;
  tight: boolean;
}

export function canvasRoom(paneWidth: number, outlineOpen: boolean): CanvasRoom {
  const narrow = paneWidth < 990;
  const inset = !narrow && outlineOpen ? 264 : 0;
  const tight = inset > 0 && paneWidth < 1220;
  return { narrow, inset, tight };
}
