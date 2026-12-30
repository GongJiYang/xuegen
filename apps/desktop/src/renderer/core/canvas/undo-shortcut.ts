export type UndoShortcut = "undo" | "redo";

export function undoShortcutOf(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): UndoShortcut | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
  if (event.key.toLowerCase() !== "z") return null;
  return event.shiftKey ? "redo" : "undo";
}

function elementOf(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

export function isTextTarget(target: EventTarget | null): boolean {
  const element = elementOf(target);
  if (element === null) return false;
  const match = element.closest("input, textarea, select, [contenteditable]");
  if (match === null) return false;
  if (match.matches("input, textarea, select")) return true;
  return match.getAttribute("contenteditable")?.toLowerCase() !== "false";
}
