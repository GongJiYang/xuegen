export const CANVAS_INTERACTIVE_SELECTOR =
  "button, a, input, textarea, select, label, [role='menuitem'], [role='dialog'], [contenteditable='true']";

export function isCanvasOwnEvent(currentTarget: EventTarget | null, target: EventTarget | null): target is Element {
  return currentTarget instanceof Node && target instanceof Element && currentTarget.contains(target);
}

export function isInteractiveTarget(target: Element): boolean {
  return target.closest(CANVAS_INTERACTIVE_SELECTOR) !== null;
}

export const CANVAS_UI_SELECTOR =
  ".bear-canvas-ask, .bear-canvas-back, .bear-canvas-sel-float, .bear-answer-skeleton, .bear-find-list";
