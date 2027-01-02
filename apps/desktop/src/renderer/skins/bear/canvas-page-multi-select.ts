import { useEffect, useRef, type RefObject } from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import type { CanvasColor, CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import {
  placeNodeTool,
  type NodeToolPlacement,
  type PlaceRect,
  type PlaceSize,
} from "../../core/canvas/node-tool-place.js";
import { stopNoteEdit } from "../../core/canvas/note-edit-store.js";
import { isTextTarget } from "../../core/canvas/undo-shortcut.js";
import { SHORTCUT_BLOCKERS } from "../../core/canvas/view-mode.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { isInteractiveTarget } from "./canvas-events.js";

const MARGIN = 8;
const GAP = 8;
const DOUBLE_CLICK_WINDOW_MS = 600;

export interface MultiLatest {
  doc: CanvasDoc;
  nodes: readonly CanvasPageNode[];
  store: CanvasDocStore;
  selectedIds: readonly string[];
  setSelectedIds: (ids: readonly string[]) => void;
  viewOnly: boolean;
}

export function toggleSelectedId(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

export function commonColorOf(doc: CanvasDoc, ids: readonly string[]): CanvasColor | null | undefined {
  const colors = new Map<string, CanvasColor | null>();
  for (const node of doc.nodes) colors.set(node.id, node.color ?? null);
  let found = false;
  let color: CanvasColor | null = null;
  for (const id of ids) {
    if (!colors.has(id)) continue;
    const next = colors.get(id) ?? null;
    if (!found) {
      found = true;
      color = next;
    } else if (next !== color) {
      return undefined;
    }
  }
  return found ? color : null;
}

export function screenRectOf(
  ids: readonly string[],
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
  view: CanvasView,
): PlaceRect | null {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  let found = false;
  for (const id of ids) {
    const point = positions.get(id);
    const size = sizes.get(id);
    if (point === undefined || size === undefined) continue;
    found = true;
    left = Math.min(left, point.x * view.scale + view.x);
    top = Math.min(top, point.y * view.scale + view.y);
    right = Math.max(right, (point.x + size.w) * view.scale + view.x);
    bottom = Math.max(bottom, (point.y + size.h) * view.scale + view.y);
  }
  if (!found) return null;
  return { left, top, right, bottom };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function fallbackTop(input: {
  tool: PlaceSize;
  canvas: PlaceSize;
  visible: PlaceRect;
}): NodeToolPlacement {
  const { tool, canvas, visible } = input;
  const center = (visible.left + visible.right) / 2;
  const left = clamp(center - tool.w / 2, MARGIN, canvas.w - MARGIN - tool.w);
  const top = clamp(visible.top + GAP, MARGIN, canvas.h - MARGIN - tool.h);
  return { left, top, where: "top" };
}

export function placeMultiTool(input: {
  card: PlaceRect | null;
  tool: PlaceSize;
  canvas: PlaceSize;
  visible: PlaceRect;
  topRow: readonly PlaceRect[];
  belowAvoid?: readonly PlaceRect[];
}): NodeToolPlacement | null {
  const { card, tool, canvas, visible, topRow, belowAvoid = [] } = input;
  if (tool.w <= 0 || tool.h <= 0) return null;
  const fallback = fallbackTop({ tool, canvas, visible });
  if (card === null) return fallback;
  const width = card.right - card.left;
  const height = card.bottom - card.top;
  if (width > visible.right - visible.left || height > visible.bottom - visible.top) return fallback;
  return placeNodeTool({ card, tool, canvas, visible, topRow, belowAvoid }) ?? fallback;
}

export function multiCardIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  if (isInteractiveTarget(target)) return null;
  if (target.closest(".bear-canvas-handle, .bear-canvas-edge-hit") !== null) return null;
  const slot = target.closest<HTMLElement>("[data-node-slot]");
  const id = slot?.dataset.nodeSlot;
  if (id === undefined || id === "root") return null;
  return id;
}

export function isSelectAllShortcut(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
): boolean {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
  return event.key.toLowerCase() === "a";
}

export function isRemoveKey(key: string): boolean {
  return key === "Delete" || key === "Backspace";
}

export function useCanvasMultiEvents({
  canvasId,
  viewportRef,
  latestRef,
  openRef,
  setOpen,
  deleteSelected,
}: {
  canvasId: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  latestRef: RefObject<MultiLatest>;
  openRef: RefObject<boolean>;
  setOpen: (next: boolean) => void;
  deleteSelected: () => void;
}): void {
  const shiftGestureRef = useRef(false);
  const lastShiftAtRef = useRef(0);
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    let gestureTimer: ReturnType<typeof setTimeout> | null = null;
    const focusInCanvasOrBody = (): boolean => {
      const active = document.activeElement;
      if (active === null || active === document.body || active === document.documentElement) return true;
      return active === element || element.contains(active);
    };
    const blockedKeyTarget = (target: EventTarget | null): boolean =>
      target instanceof Element && target.closest("[data-find-card], .bear-find") !== null;
    const onPointerDown = (event: PointerEvent): void => {
      const latest = latestRef.current;
      if (event.button !== 0) return;
      if (!event.shiftKey) {
        shiftGestureRef.current = false;
        return;
      }
      if (latest.viewOnly) return;
      const id = multiCardIdOf(event.target);
      if (id === null) return;
      event.preventDefault();
      event.stopPropagation();
      shiftGestureRef.current = true;
      lastShiftAtRef.current = Date.now();
      stopNoteEdit();
      element.focus({ preventScroll: true });
      latest.setSelectedIds(toggleSelectedId(latest.selectedIds, id));
    };
    const onMouseDown = (event: MouseEvent): void => {
      const latest = latestRef.current;
      if (event.button !== 0 || latest.viewOnly) return;
      if (!event.shiftKey && !shiftGestureRef.current) return;
      if (multiCardIdOf(event.target) === null) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onPointerUp = (): void => {
      if (!shiftGestureRef.current) return;
      if (gestureTimer !== null) clearTimeout(gestureTimer);
      gestureTimer = setTimeout(() => {
        gestureTimer = null;
        shiftGestureRef.current = false;
      }, 0);
    };
    const onPointerCancel = (): void => {
      shiftGestureRef.current = false;
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (!shiftGestureRef.current) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest("[data-node-slot]") === null) return;
      event.stopPropagation();
      if (document.activeElement !== element) element.focus({ preventScroll: true });
    };
    const onClick = (event: MouseEvent): void => {
      const latest = latestRef.current;
      if (latest.viewOnly) {
        shiftGestureRef.current = false;
        return;
      }
      if (!event.shiftKey && !shiftGestureRef.current) return;
      if (multiCardIdOf(event.target) === null) return;
      event.preventDefault();
      event.stopPropagation();
      shiftGestureRef.current = false;
      lastShiftAtRef.current = Date.now();
    };
    const onDoubleClick = (event: MouseEvent): void => {
      if (latestRef.current.viewOnly) return;
      const target = event.target;
      if (!(target instanceof Node) || !(target === element || element.contains(target))) return;
      const recent = Date.now() - lastShiftAtRef.current < DOUBLE_CLICK_WINDOW_MS;
      if (!event.shiftKey && !recent) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      const latest = latestRef.current;
      if (latest.viewOnly || event.isComposing) return;
      if (isTextTarget(event.target) || isTextTarget(document.activeElement)) return;
      if (document.querySelector(SHORTCUT_BLOCKERS) !== null) return;
      if (element.closest("[hidden]") !== null || blockedKeyTarget(event.target)) return;
      const target = event.target;
      const inViewportTarget = target instanceof Node && (target === element || element.contains(target));
      if (!inViewportTarget && !focusInCanvasOrBody()) return;
      if (isSelectAllShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        latest.setSelectedIds(latest.nodes.map((entry) => entry.id));
        return;
      }
      if (event.key === "Escape") {
        if (latest.selectedIds.length < 2) return;
        event.preventDefault();
        event.stopPropagation();
        if (openRef.current) {
          setOpen(false);
          return;
        }
        latest.setSelectedIds([]);
        return;
      }
      if (isRemoveKey(event.key)) {
        if (latest.selectedIds.length < 2) return;
        event.preventDefault();
        event.stopPropagation();
        deleteSelected();
      }
    };
    element.addEventListener("pointerdown", onPointerDown, true);
    element.addEventListener("mousedown", onMouseDown, true);
    element.addEventListener("pointerup", onPointerUp, true);
    element.addEventListener("pointercancel", onPointerCancel, true);
    element.addEventListener("focusin", onFocusIn, true);
    element.addEventListener("click", onClick, true);
    window.addEventListener("dblclick", onDoubleClick, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      if (gestureTimer !== null) clearTimeout(gestureTimer);
      element.removeEventListener("pointerdown", onPointerDown, true);
      element.removeEventListener("mousedown", onMouseDown, true);
      element.removeEventListener("pointerup", onPointerUp, true);
      element.removeEventListener("pointercancel", onPointerCancel, true);
      element.removeEventListener("focusin", onFocusIn, true);
      element.removeEventListener("click", onClick, true);
      window.removeEventListener("dblclick", onDoubleClick, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [canvasId, deleteSelected, latestRef, openRef, setOpen, viewportRef]);
}
