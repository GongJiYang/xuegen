import { useCallback, useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { navStrings } from "../../core/nav/strings.js";
import {
  SIDEBAR_DRAG_MIME,
  areaItemsOf,
  areaNameOf,
  areaOfKey,
  moveAreaOp,
  moveEntryOp,
  pinEntryOp,
  type SidebarDragSource,
  type SidebarDropMark,
} from "./sidebar-areas-dnd.js";

interface DropState {
  kind: "entry" | "area" | "pins";
  key: string;
  mark: SidebarDropMark;
}

export interface SidebarAreaDragHandlers {
  rowDropMark(key: string): SidebarDropMark | null;
  areaDropMark(id: string): SidebarDropMark | null;
  pinnedDropMark(): SidebarDropMark | null;
  rowDragStart(event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void;
  rowDragOver(event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void;
  rowDrop(event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void;
  areaDragStart(event: DragEvent<HTMLDivElement>, areaId: string): void;
  areaDragOver(event: DragEvent<HTMLDivElement>, areaId: string | null): void;
  areaDrop(event: DragEvent<HTMLDivElement>, areaId: string | null): void;
  pinnedDragOver(event: DragEvent<HTMLDivElement>): void;
  pinnedDrop(event: DragEvent<HTMLDivElement>): void;
  dragEnd(): void;
}

function positionOf(event: DragEvent<HTMLDivElement>): "before" | "after" {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
}

function setDragData(event: DragEvent<HTMLDivElement>, value: string): void {
  if (event.dataTransfer === null || event.dataTransfer === undefined) return;
  event.dataTransfer.effectAllowed = "move";
  try {
    event.dataTransfer.setData(SIDEBAR_DRAG_MIME, value);
  } catch {
    return;
  }
}

export function useSidebarAreaDrag(input: {
  layout: SidebarLayout | null;
  scrollRef: RefObject<HTMLDivElement | null>;
  perform(ops: SidebarLayoutOp[], notice?: string): void;
}): SidebarAreaDragHandlers {
  const { layout, scrollRef, perform } = input;
  const dragRef = useRef<SidebarDragSource | null>(null);
  const [drop, setDrop] = useState<DropState | null>(null);
  const pointerYRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);
  const layoutRef = useRef(layout);
  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);
  const stopFrame = useCallback((): void => {
    if (frameRef.current !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    pointerYRef.current = null;
  }, []);
  useEffect(() => stopFrame, [stopFrame]);
  const autoScroll = useCallback(
    (clientY: number): void => {
      pointerYRef.current = clientY;
      if (frameRef.current !== null) return;
      if (typeof requestAnimationFrame !== "function") {
        const element = scrollRef.current;
        if (element !== null) {
          const rect = element.getBoundingClientRect();
          if (rect.height > 0 && clientY < rect.top + 32) element.scrollTop -= 12;
          else if (rect.height > 0 && clientY > rect.bottom - 32) element.scrollTop += 12;
        }
        return;
      }
      const step = (): void => {
        const element = scrollRef.current;
        const y = pointerYRef.current;
        if (element === null || y === null) {
          frameRef.current = null;
          return;
        }
        const rect = element.getBoundingClientRect();
        if (rect.height > 0 && y < rect.top + 32) element.scrollTop -= 12;
        else if (rect.height > 0 && y > rect.bottom - 32) element.scrollTop += 12;
        else {
          frameRef.current = null;
          return;
        }
        frameRef.current = requestAnimationFrame(step);
      };
      frameRef.current = requestAnimationFrame(step);
    },
    [scrollRef],
  );
  const clear = useCallback((): void => {
    dragRef.current = null;
    setDrop(null);
    stopFrame();
  }, [stopFrame]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || dragRef.current === null) return;
      event.preventDefault();
      clear();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clear]);
  const rowDragStart = useCallback((event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void => {
    event.stopPropagation();
    dragRef.current = { kind: "entry", key: entry.key, pinned };
    setDragData(event, `entry:${entry.key}`);
  }, []);
  const areaDragStart = useCallback((event: DragEvent<HTMLDivElement>, areaId: string): void => {
    event.stopPropagation();
    dragRef.current = { kind: "area", id: areaId };
    setDragData(event, `area:${areaId}`);
  }, []);
  const rowDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void => {
      const source = dragRef.current;
      if (source === null || source.kind !== "entry") return;
      event.preventDefault();
      event.stopPropagation();
      autoScroll(event.clientY);
      if (pinned) setDrop({ kind: "entry", key: entry.key, mark: positionOf(event) });
      else setDrop({ kind: "entry", key: entry.key, mark: positionOf(event) });
    },
    [autoScroll],
  );
  const dropOnRow = useCallback(
    (source: Extract<SidebarDragSource, { kind: "entry" }>, entry: SidebarEntry, pinned: boolean, position: "before" | "after"): void => {
      const current = layoutRef.current;
      if (current === null || source.key === entry.key) return;
      if (pinned) {
        const op = pinEntryOp(current, source.key, entry.key, position);
        if (source.pinned) perform([op]);
        else perform([op], navStrings.pinnedToast);
        return;
      }
      const targetArea = areaOfKey(current, entry.key);
      const sourceArea = areaOfKey(current, source.key);
      const move = moveEntryOp(current, source.key, targetArea, entry.key, position);
      if (source.pinned) {
        const notice =
          targetArea !== sourceArea
            ? navStrings.movedToArea(areaNameOf(current, targetArea))
            : navStrings.unpinnedToast;
        perform([move, { op: "unpinItem", key: source.key }], notice);
        return;
      }
      if (targetArea !== sourceArea) perform([move], navStrings.movedToArea(areaNameOf(current, targetArea)));
      else perform([move]);
    },
    [perform],
  );
  const rowDrop = useCallback(
    (event: DragEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void => {
      const source = dragRef.current;
      if (source === null || source.kind !== "entry") return;
      event.preventDefault();
      event.stopPropagation();
      const position = positionOf(event);
      clear();
      dropOnRow(source, entry, pinned, position);
    },
    [clear, dropOnRow],
  );
  const dropOnArea = useCallback(
    (source: SidebarDragSource, areaId: string | null, position: "before" | "after"): void => {
      const current = layoutRef.current;
      if (current === null) return;
      if (source.kind === "area") {
        if (source.id === areaId) return;
        perform([moveAreaOp(current, source.id, areaId, position)]);
        return;
      }
      const sourceArea = areaOfKey(current, source.key);
      const move = moveEntryOp(current, source.key, areaId, null, "before");
      if (source.pinned) {
        const notice =
          sourceArea !== areaId
            ? navStrings.movedToArea(areaNameOf(current, areaId))
            : navStrings.unpinnedToast;
        perform([move, { op: "unpinItem", key: source.key }], notice);
        return;
      }
      if (sourceArea !== areaId) perform([move], navStrings.movedToArea(areaNameOf(current, areaId)));
      else if (areaItemsOf(current, areaId)[0] !== source.key) perform([move]);
    },
    [perform],
  );
  const areaDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>, areaId: string | null): void => {
      const source = dragRef.current;
      if (source === null) return;
      if (source.kind === "entry") {
        event.preventDefault();
        event.stopPropagation();
        autoScroll(event.clientY);
        setDrop({ kind: "area", key: areaId ?? "no", mark: "into" });
        return;
      }
      if (source.id === areaId) return;
      event.preventDefault();
      event.stopPropagation();
      autoScroll(event.clientY);
      const mark = areaId === null ? "before" : positionOf(event);
      setDrop({ kind: "area", key: areaId ?? "no", mark });
    },
    [autoScroll],
  );
  const areaDrop = useCallback(
    (event: DragEvent<HTMLDivElement>, areaId: string | null): void => {
      const source = dragRef.current;
      if (source === null) return;
      event.preventDefault();
      event.stopPropagation();
      const position = areaId === null ? "before" : positionOf(event);
      clear();
      dropOnArea(source, areaId, position);
    },
    [clear, dropOnArea],
  );
  const pinnedDragOver = useCallback(
    (event: DragEvent<HTMLDivElement>): void => {
      const source = dragRef.current;
      if (source === null || source.kind !== "entry") return;
      event.preventDefault();
      event.stopPropagation();
      autoScroll(event.clientY);
      setDrop({ kind: "pins", key: "", mark: "into" });
    },
    [autoScroll],
  );
  const pinnedDrop = useCallback(
    (event: DragEvent<HTMLDivElement>): void => {
      const source = dragRef.current;
      if (source === null || source.kind !== "entry") return;
      event.preventDefault();
      event.stopPropagation();
      const current = layoutRef.current;
      clear();
      if (current === null || source.pinned) return;
      perform([pinEntryOp(current, source.key, null, "after")], navStrings.pinnedToast);
    },
    [clear, perform],
  );
  const rowDropMark = useCallback(
    (key: string): SidebarDropMark | null => (drop?.kind === "entry" && drop.key === key ? drop.mark : null),
    [drop],
  );
  const areaDropMark = useCallback(
    (id: string): SidebarDropMark | null => (drop?.kind === "area" && drop.key === id ? drop.mark : null),
    [drop],
  );
  const pinnedDropMark = useCallback(
    (): SidebarDropMark | null => (drop?.kind === "pins" ? drop.mark : null),
    [drop],
  );
  return {
    rowDropMark,
    areaDropMark,
    pinnedDropMark,
    rowDragStart,
    rowDragOver,
    rowDrop,
    areaDragStart,
    areaDragOver,
    areaDrop,
    pinnedDragOver,
    pinnedDrop,
    dragEnd: clear,
  };
}
