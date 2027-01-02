import { useCallback, useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { CanvasLink, CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { newLinkId } from "../../core/lesson-canvas/new-note.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { toWorld } from "../../core/lesson-canvas/viewport.js";

type HandleSide = "top" | "right" | "bottom" | "left";

interface ActiveLinkDrag {
  pointerId: number;
  from: string;
  start: CanvasPoint;
  point: CanvasPoint;
  preview: SVGPathElement | null;
  highlighted: HTMLElement | null;
  highlightedId: string | null;
}

export interface CanvasLinkDragOptions {
  viewportRef: RefObject<HTMLDivElement | null>;
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  links: readonly CanvasLink[];
  dispatch: (action: CanvasAction) => void;
  setSelectedLink: (id: string | null) => void;
  nextLinkId?: () => string;
  makeLinkId?: () => string;
  autoSelectLink?: boolean;
  viewOnly?: boolean | undefined;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function sideOf(value: string | undefined): HandleSide {
  if (value === "right" || value === "bottom" || value === "left") return value;
  return "top";
}

function handlePoint(point: CanvasPoint, size: CanvasSize | undefined, side: HandleSide): CanvasPoint {
  const width = size?.w ?? 0;
  const height = size?.h ?? 0;
  if (side === "top") return { x: point.x + width / 2, y: point.y };
  if (side === "right") return { x: point.x + width, y: point.y + height / 2 };
  if (side === "bottom") return { x: point.x + width / 2, y: point.y + height };
  return { x: point.x, y: point.y + height / 2 };
}

function previewLine(start: CanvasPoint, point: CanvasPoint): string {
  return `M${round1(start.x)},${round1(start.y)} L${round1(point.x)},${round1(point.y)}`;
}

function slotIdAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const slot = target.closest<HTMLElement>("[data-node-slot]");
  return slot?.dataset.nodeSlot ?? null;
}

function nodeAtPoint(
  point: CanvasPoint,
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
): string | null {
  for (const [id, position] of positions) {
    const size = sizes.get(id);
    if (size === undefined) continue;
    if (point.x < position.x || point.x > position.x + size.w) continue;
    if (point.y < position.y || point.y > position.y + size.h) continue;
    return id;
  }
  return null;
}

function worldPointAt(viewport: HTMLElement, view: LiveView, event: PointerEvent): CanvasPoint {
  const rect = viewport.getBoundingClientRect();
  return toWorld(view.get(), { x: event.clientX - rect.left, y: event.clientY - rect.top });
}

export function useCanvasLinkDrag({
  viewportRef,
  live,
  positions,
  sizes,
  links,
  dispatch,
  setSelectedLink,
  nextLinkId,
  makeLinkId,
  autoSelectLink = true,
  viewOnly = false,
}: CanvasLinkDragOptions): void {
  const get = live.get;
  useEffect(() => {
    const current = viewportRef.current;
    if (current === null) return;
    const viewport: HTMLDivElement = current;
    let active: ActiveLinkDrag | null = null;

    const clearHighlighted = (slot: HTMLElement): void => {
      delete slot.dataset.linkTarget;
      for (const node of slot.querySelectorAll<HTMLElement>("[data-link-target]")) {
        delete node.dataset.linkTarget;
      }
    };

    const clearPreview = (drag: ActiveLinkDrag): void => {
      if (drag.preview !== null) drag.preview.setAttribute("d", "");
      if (drag.highlighted !== null) clearHighlighted(drag.highlighted);
    };

    const detach = (): void => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
    };

    const highlight = (drag: ActiveLinkDrag, id: string | null): void => {
      const next = id !== null && id !== drag.from ? id : null;
      if (next === drag.highlightedId) return;
      if (drag.highlighted !== null) clearHighlighted(drag.highlighted);
      drag.highlightedId = next;
      drag.highlighted = null;
      if (next === null) return;
      const slot = viewport.querySelector<HTMLElement>(`[data-node-slot="${next}"]`);
      if (slot === null) return;
      slot.dataset.linkTarget = "";
      const node = slot.querySelector<HTMLElement>(".bear-node");
      if (node !== null) node.dataset.linkTarget = "";
      drag.highlighted = slot;
    };

    function onMove(event: PointerEvent): void {
      const drag = active;
      if (drag === null || drag.pointerId !== event.pointerId) return;
      drag.point = worldPointAt(viewport, live, event);
      if (drag.preview !== null) drag.preview.setAttribute("d", previewLine(drag.start, drag.point));
      const geometric = nodeAtPoint(drag.point, positions, sizes);
      highlight(drag, geometric ?? slotIdAt(event.target));
    }

    function onUp(event: PointerEvent): void {
      const drag = active;
      if (drag === null || drag.pointerId !== event.pointerId) return;
      active = null;
      detach();
      const target = slotIdAt(event.target) ?? nodeAtPoint(drag.point, positions, sizes);
      clearPreview(drag);
      if (target === null || target === drag.from) return;
      if (links.some((link) => link.from === drag.from && link.to === target)) return;
      const id = newLinkId(links, nextLinkId ?? makeLinkId);
      dispatch({ type: "link", link: { id, from: drag.from, to: target, color: null, label: "" } });
      if (autoSelectLink) setSelectedLink(id);
    }

    function onCancel(event: PointerEvent): void {
      const drag = active;
      if (drag === null || (event.pointerId !== undefined && drag.pointerId !== event.pointerId)) return;
      active = null;
      detach();
      clearPreview(drag);
    }

    function onKey(event: KeyboardEvent): void {
      if (event.key !== "Escape" || active === null) return;
      event.preventDefault();
      event.stopPropagation();
      const drag = active;
      active = null;
      detach();
      clearPreview(drag);
    }

    function onDown(event: PointerEvent): void {
      if (viewOnly || event.button !== 0 || active !== null) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const handle = target.closest<HTMLElement>(".bear-canvas-handle");
      if (handle === null) return;
      const slot = handle.closest<HTMLElement>("[data-node-slot]");
      const from = slot?.dataset.nodeSlot;
      if (slot === null || slot === undefined || from === undefined || from === "root") return;
      const point = positions.get(from);
      if (point === undefined) return;
      const start = handlePoint(point, sizes.get(from), sideOf(handle.dataset.side));
      const preview = viewport.querySelector<SVGPathElement>('.bear-canvas-edge[data-kind="preview"]');
      active = {
        pointerId: event.pointerId,
        from,
        start,
        point: start,
        preview,
        highlighted: null,
        highlightedId: null,
      };
      if (preview !== null) preview.setAttribute("d", previewLine(start, start));
      event.preventDefault();
      event.stopPropagation();
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey, true);
    }

    const onClick = (event: MouseEvent): void => {
      if (viewOnly) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const hit = target.closest<Element>(".bear-canvas-edge-hit");
      if (hit === null) return;
      const linkId = hit instanceof SVGElement ? hit.dataset.linkId ?? null : null;
      if (linkId === null) return;
      event.stopPropagation();
      setSelectedLink(linkId);
    };

    viewport.addEventListener("pointerdown", onDown);
    viewport.addEventListener("click", onClick);
    return () => {
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("click", onClick);
      if (active !== null) clearPreview(active);
      detach();
    };
  }, [viewportRef, get, live, positions, sizes, links, dispatch, setSelectedLink, nextLinkId, makeLinkId, autoSelectLink, viewOnly]);
}

type Selection = { kind: "nodes"; ids: readonly string[] } | { kind: "link"; id: string } | null;

const EMPTY_IDS: readonly string[] = [];

function normalizeIds(ids: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sameIds(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export interface CanvasSelection {
  selected: string | null;
  selectedIds: readonly string[];
  selectedLink: string | null;
  setSelected: Dispatch<SetStateAction<string | null>>;
  setSelectedIds: (ids: readonly string[]) => void;
  setSelectedLink: Dispatch<SetStateAction<string | null>>;
}

export function useCanvasSelection(): CanvasSelection {
  const [selection, setSelection] = useState<Selection>(null);
  const selectedIds = selection?.kind === "nodes" ? selection.ids : EMPTY_IDS;
  const selected = selectedIds.length === 1 ? (selectedIds[0] ?? null) : null;
  const selectedLink = selection?.kind === "link" ? selection.id : null;

  const setSelected = useCallback<Dispatch<SetStateAction<string | null>>>((next) => {
    setSelection((previous) => {
      const previousIds = previous?.kind === "nodes" ? previous.ids : EMPTY_IDS;
      const current = previousIds.length === 1 ? (previousIds[0] ?? null) : null;
      const id = typeof next === "function" ? next(current) : next;
      if (id === null) return previous === null ? previous : null;
      if (previous?.kind === "nodes" && previous.ids.length === 1 && previous.ids[0] === id) return previous;
      return { kind: "nodes", ids: [id] };
    });
  }, []);

  const setSelectedIds = useCallback((ids: readonly string[]): void => {
    const normalized = normalizeIds(ids);
    setSelection((previous) => {
      if (normalized.length === 0) return previous === null ? previous : null;
      if (previous?.kind === "nodes" && sameIds(previous.ids, normalized)) return previous;
      return { kind: "nodes", ids: normalized };
    });
  }, []);

  const setSelectedLink = useCallback<Dispatch<SetStateAction<string | null>>>((next) => {
    setSelection((previous) => {
      const current = previous?.kind === "link" ? previous.id : null;
      const id = typeof next === "function" ? next(current) : next;
      if (id === null) return previous === null ? previous : null;
      if (previous?.kind === "link" && previous.id === id) return previous;
      return { kind: "link", id };
    });
  }, []);

  return { selected, selectedIds, selectedLink, setSelected, setSelectedIds, setSelectedLink };
}
