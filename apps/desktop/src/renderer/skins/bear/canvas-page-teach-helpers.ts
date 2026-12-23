import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { materialOf } from "../../core/canvas/material-view.js";

export function sameView(left: CanvasView, right: CanvasView): boolean {
  return left.x === right.x && left.y === right.y && left.scale === right.scale;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.matches("input, textarea, select, [contenteditable='true']")) return true;
  return target.closest("[contenteditable='true']") !== null;
}

export function materialNodeById(doc: CanvasDoc, id: string): CanvasDocNode | undefined {
  return doc.nodes.find((node) => node.id === id && materialOf(node) !== null);
}
