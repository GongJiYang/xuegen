export const CANVAS_INTERACTIVE_SELECTOR =
  "button, a, input, textarea, select, label, [role='menuitem'], [role='dialog'], [contenteditable='true']";

export const CANVAS_OVERLAY_SELECTOR = [
  ".bear-canvas-tools",
  ".bear-canvas-outline",
  ".bear-article-stack",
  ".bear-canvas-error",
  ".bear-canvas-ending",
  ".bear-canvas-float",
  ".bear-canvas-multi",
  ".bear-canvas-page-title",
  ".bear-canvas-toast",
  ".bear-canvas-handle",
  ".bear-canvas-ask",
  ".bear-canvas-back",
  ".bear-canvas-sel-float",
  ".bear-answer-skeleton",
].join(", ");

export const CANVAS_PAN_EXCLUDE_SELECTOR = `${CANVAS_OVERLAY_SELECTOR}, .bear-canvas-edge-hit`;

export function isCanvasOwnEvent(currentTarget: EventTarget | null, target: EventTarget | null): target is Element {
  return currentTarget instanceof Node && target instanceof Element && currentTarget.contains(target);
}

export function isInteractiveTarget(target: Element): boolean {
  return target.closest(CANVAS_INTERACTIVE_SELECTOR) !== null;
}

export function isCanvasBlankTarget(
  currentTarget: EventTarget | null,
  target: EventTarget | null,
  selector: string,
): boolean {
  if (!isCanvasOwnEvent(currentTarget, target)) return false;
  if (isInteractiveTarget(target)) return false;
  if (target.closest(".bear-node, [data-node-slot]") !== null) return false;
  return target.closest(selector) === null;
}
