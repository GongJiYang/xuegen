export function learningCardKey(canvasId: string): string {
  return `xuegen.canvas.learning.${canvasId}`;
}

export function readLearningCardId(canvasId: string): string | null {
  try {
    const value = window.localStorage.getItem(learningCardKey(canvasId));
    return value === null || value === "" ? null : value;
  } catch {
    return null;
  }
}

export function writeLearningCardId(canvasId: string, id: string | null): void {
  try {
    if (id === null) window.localStorage.removeItem(learningCardKey(canvasId));
    else window.localStorage.setItem(learningCardKey(canvasId), id);
  } catch {
    return;
  }
}
