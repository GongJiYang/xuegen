import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import {
  boxBetween,
  canvasBoxToScreen,
  hitCardIds,
  screenRectToCanvas,
  type BoxCardRect,
  type CanvasBox,
} from "../../core/canvas/box-select.js";

export interface ActiveBox {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  rootRect: DOMRect;
  startWorld: CanvasPoint;
  originals: readonly string[];
  moved: boolean;
  captured: boolean;
  cards: readonly BoxCardRect[];
  cardElements: Map<string, HTMLElement>;
  boxElement: HTMLDivElement | null;
  frame: number | null;
  hitIds: Set<string>;
}

export interface BoxLatestNodes {
  nodes: readonly { id: string }[];
}

const BOX_CLASS = "bear-canvas-box";

export function setCaptured(element: HTMLElement, pointerId: number): boolean {
  if (typeof element.setPointerCapture !== "function") return false;
  try {
    element.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function snapshotCards(
  root: HTMLElement,
  rootRect: DOMRect,
  view: LiveView["committed"],
): { cards: BoxCardRect[]; elements: Map<string, HTMLElement> } {
  const cards: BoxCardRect[] = [];
  const elements = new Map<string, HTMLElement>();
  const origin = { x: rootRect.left, y: rootRect.top };
  for (const slot of root.querySelectorAll<HTMLElement>("[data-node-slot]")) {
    const id = slot.dataset.nodeSlot;
    if (id === undefined || id === "root" || elements.has(id)) continue;
    if (slot.style.visibility === "hidden") continue;
    const element = slot.querySelector<HTMLElement>(".bear-node") ?? slot;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const box = screenRectToCanvas(
      { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      origin,
      view,
    );
    cards.push({ id, ...box });
    elements.set(id, element);
  }
  return { cards, elements };
}

export function createBoxElement(root: HTMLElement): HTMLDivElement {
  const box = document.createElement("div");
  box.className = BOX_CLASS;
  root.append(box);
  return box;
}

export function boxAt(gesture: ActiveBox, view: LiveView["committed"]): CanvasBox {
  const currentWorld = {
    x: (gesture.lastX - gesture.rootRect.left - view.x) / view.scale,
    y: (gesture.lastY - gesture.rootRect.top - view.y) / view.scale,
  };
  return boxBetween(gesture.startWorld, currentWorld);
}

export function paintBox(gesture: ActiveBox, box: CanvasBox, view: LiveView["committed"]): void {
  const element = gesture.boxElement;
  if (element === null) return;
  const screen = canvasBoxToScreen(box, { x: 0, y: 0 }, view);
  element.style.left = `${screen.left}px`;
  element.style.top = `${screen.top}px`;
  element.style.width = `${screen.right - screen.left}px`;
  element.style.height = `${screen.bottom - screen.top}px`;
}

export function presentIds(latest: BoxLatestNodes): Set<string> {
  return new Set(latest.nodes.map((node) => node.id));
}

export function hitsOf(gesture: ActiveBox, box: CanvasBox, present: ReadonlySet<string>): string[] {
  return hitCardIds(box, gesture.cards).filter((id) => {
    if (!present.has(id)) return false;
    return gesture.cardElements.get(id)?.isConnected === true;
  });
}

export function applyHits(gesture: ActiveBox, hits: readonly string[]): void {
  const next = new Set(hits);
  for (const id of gesture.hitIds) {
    if (next.has(id)) continue;
    const element = gesture.cardElements.get(id);
    if (element !== undefined) delete element.dataset.boxHit;
  }
  for (const id of next) {
    if (gesture.hitIds.has(id)) continue;
    const element = gesture.cardElements.get(id);
    if (element !== undefined) element.dataset.boxHit = "";
  }
  gesture.hitIds = next;
}

export function clearHits(gesture: ActiveBox): void {
  for (const id of gesture.hitIds) {
    const element = gesture.cardElements.get(id);
    if (element !== undefined) delete element.dataset.boxHit;
  }
  gesture.hitIds = new Set();
}
