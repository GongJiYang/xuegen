/** A screen work area (logical pixels), e.g. `screen.getPrimaryDisplay().workAreaSize`. */
export interface WorkArea {
  width: number;
  height: number;
}

/** The smallest window we allow, matching the BrowserWindow `minWidth`/`minHeight`. */
const MIN_WIDTH = 900;
const MIN_HEIGHT = 600;

/**
 * The fixed window size every launch opens with: cap at 1440×900 and leave a
 * 96px width / 64px height margin around the display work area. We never
 * remember the previous size, so each open looks the same.
 */
export function initialWindowSize(area: WorkArea): { width: number; height: number } {
  return {
    width: Math.max(MIN_WIDTH, Math.min(1440, area.width - 96)),
    height: Math.max(MIN_HEIGHT, Math.min(900, area.height - 64)),
  };
}
