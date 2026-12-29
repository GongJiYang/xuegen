export const CANVAS_STUDY_HIDDEN_KEY = "xuegen.canvas.study.hidden";

export function readCanvasStudyHidden(): boolean {
  try {
    return window.localStorage.getItem(CANVAS_STUDY_HIDDEN_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writeCanvasStudyHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(CANVAS_STUDY_HIDDEN_KEY, hidden ? "1" : "0");
  } catch {
    return;
  }
}
