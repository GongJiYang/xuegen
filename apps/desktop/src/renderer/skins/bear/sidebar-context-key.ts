import type { KeyboardEvent } from "react";

export function openContextMenuOnKey(event: KeyboardEvent<HTMLElement>): boolean {
  if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return false;
  event.preventDefault();
  const element = event.currentTarget;
  const rect = element.getBoundingClientRect();
  element.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + Math.min(24, rect.width / 2),
      clientY: rect.top + Math.min(24, rect.height / 2),
    }),
  );
  return true;
}
