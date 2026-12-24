import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { answerXuegenFrom } from "@shared/canvas-ask.js";
import type { CanvasInsets, CanvasView } from "../lesson-canvas/viewport.js";
import { fileNameOf } from "./page-model.js";
import { materialOf } from "./material-view.js";
import { canvasStrings } from "./strings.js";
import { lessonCardOf } from "./teach-view.js";

function clippedText(text: string, max: number): string {
  return [...text.trim()].slice(0, max).join("");
}

export function answerNodeOf(node: CanvasDocNode): ReturnType<typeof answerXuegenFrom> {
  return answerXuegenFrom(node.xuegen);
}

export function cardTitleForAsk(node: CanvasDocNode): string | null {
  const lesson = lessonCardOf(node);
  if (lesson !== null) return lesson.card.title;
  const answer = answerNodeOf(node);
  if (answer !== null) return answer.answer.title;
  if (node.xuegen.kind === "concept" && typeof node.xuegen.title === "string") return node.xuegen.title;
  const material = materialOf(node);
  if (material !== null) return material.title;
  if (node.xuegen.kind === "note") {
    const text = clippedText(node.text ?? "", 12);
    return text === "" ? canvasStrings.note : text;
  }
  if (node.text !== undefined && node.text.trim() !== "") return clippedText(node.text, 12);
  if (node.file !== undefined) return fileNameOf(node.file);
  if (node.url !== undefined) return node.url;
  return null;
}

export function askTargetTitle(
  doc: CanvasDoc,
  selectedId: string | null,
  learningId: string | null,
): { nodeId: string | null; title: string | null } {
  for (const id of [selectedId, learningId]) {
    if (id === null) continue;
    const node = doc.nodes.find((entry) => entry.id === id);
    if (node === undefined) continue;
    const title = cardTitleForAsk(node);
    if (title !== null && title !== "") return { nodeId: id, title };
  }
  return { nodeId: null, title: null };
}

export function learningCardIdForAsk(doc: CanvasDoc, nodeId: string | null): string | null {
  let currentId = nodeId;
  const seen = new Set<string>();
  while (currentId !== null && !seen.has(currentId)) {
    seen.add(currentId);
    const node = doc.nodes.find((entry) => entry.id === currentId);
    if (node === undefined) return null;
    if (lessonCardOf(node) !== null) return node.id;
    const answer = answerNodeOf(node);
    if (answer === null) return null;
    currentId = answer.source.node;
  }
  return null;
}


export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function rectsOverlap(left: ScreenRect, right: ScreenRect): boolean {
  return (
    left.left < right.right &&
    left.right > right.left &&
    left.top < right.bottom &&
    left.bottom > right.top
  );
}

export function backTopForOverlap(back: ScreenRect, tool: ScreenRect, gap: number): number | null {
  if (!rectsOverlap(back, tool)) return null;
  return tool.bottom + gap;
}

export function truncateBackTitle(title: string, max = 16): string {
  const chars = [...title];
  if (chars.length <= max) return title;
  return `${chars.slice(0, max - 1).join("")}…`;
}

export function screenRect(
  rect: { x: number; y: number; w: number; h: number },
  view: CanvasView,
): { left: number; top: number; right: number; bottom: number } {
  const left = rect.x * view.scale + view.x;
  const top = rect.y * view.scale + view.y;
  return {
    left,
    top,
    right: left + rect.w * view.scale,
    bottom: top + rect.h * view.scale,
  };
}

export function rectOutsideViewport(
  rect: { x: number; y: number; w: number; h: number },
  view: CanvasView,
  viewport: { w: number; h: number },
): boolean {
  if (viewport.w <= 0 || viewport.h <= 0) return false;
  const screen = screenRect(rect, view);
  return (
    screen.right <= 0 || screen.left >= viewport.w || screen.bottom <= 0 || screen.top >= viewport.h
  );
}

export function rectInsideArea(
  rect: { x: number; y: number; w: number; h: number },
  view: CanvasView,
  viewport: { w: number; h: number },
  insets: CanvasInsets,
): boolean {
  if (viewport.w <= 0 || viewport.h <= 0) return false;
  const screen = screenRect(rect, view);
  return (
    screen.left >= insets.left &&
    screen.top >= insets.top &&
    screen.right <= viewport.w - insets.right &&
    screen.bottom <= viewport.h - insets.bottom
  );
}

export function rectIntersectsArea(
  rect: { x: number; y: number; w: number; h: number },
  view: CanvasView,
  viewport: { w: number; h: number },
  insets: CanvasInsets,
): boolean {
  if (viewport.w <= 0 || viewport.h <= 0) return false;
  const screen = screenRect(rect, view);
  return (
    screen.right > insets.left &&
    screen.left < viewport.w - insets.right &&
    screen.bottom > insets.top &&
    screen.top < viewport.h - insets.bottom
  );
}

export function rectInsideViewport(
  rect: { x: number; y: number; w: number; h: number },
  view: CanvasView,
  viewport: { w: number; h: number },
): boolean {
  return !rectOutsideViewport(rect, view, viewport);
}
