import { useCallback, useMemo, type KeyboardEvent } from "react";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { LOOSE_AREA_ID } from "../../core/nav/sidebar-closed.js";
import { areaItemsOf, areaOfKey, moveAreaOp, moveEntryOp, pinEntryOp } from "./sidebar-areas-dnd.js";

interface ClosedApi {
  isClosed(id: string): boolean;
  toggle(id: string): void;
  open(id: string): void;
}

export interface SidebarAreaKeyHandlers {
  rowKeyDown(event: KeyboardEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void;
  areaKeyDown(event: KeyboardEvent<HTMLDivElement>, areaId: string | null): void;
}

function isNavControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const button = target.closest("button");
  if (button === null) return target.closest("input") !== null;
  return button.dataset.sidebarNav !== "true";
}

function navElements(event: KeyboardEvent<HTMLElement>): Element[] {
  const scope = event.currentTarget.closest(".bear-side-main") ?? document;
  return [...scope.querySelectorAll("[data-sidebar-nav='true']")];
}

function moveFocus(event: KeyboardEvent<HTMLElement>, delta: number): void {
  const all = navElements(event);
  const at = all.findIndex((element) => element === document.activeElement || element.contains(document.activeElement));
  const next = at < 0 ? undefined : all[at + delta];
  if (next === undefined) return;
  if (next instanceof HTMLElement) next.focus();
}

export function canRenameEntry(entry: SidebarEntry): boolean {
  if (entry.isChat || entry.canvasId === null) return false;
  if (entry.key.startsWith("subject:") || entry.key.startsWith("course:")) return false;
  return true;
}

export function useSidebarAreaKeys(input: {
  layout: SidebarLayout | null;
  entries: readonly SidebarEntry[];
  closed: ClosedApi;
  perform(ops: SidebarLayoutOp[], notice?: string): void;
  startRenameEntry(entry: SidebarEntry): void;
  startRenameArea(areaId: string): void;
}): SidebarAreaKeyHandlers {
  const { layout, entries, closed, perform, startRenameEntry, startRenameArea } = input;
  const entryKeys = useMemo(() => new Set(entries.map((entry) => entry.key)), [entries]);
  const rowKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, entry: SidebarEntry, pinned: boolean): void => {
      if (isNavControl(event.target)) return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const down = event.key === "ArrowDown";
        if (event.altKey) {
          event.preventDefault();
          if (layout === null) return;
          if (pinned) {
            const all = layout.pins;
            const at = all.indexOf(entry.key);
            const target = all[at + (down ? 1 : -1)];
            if (at < 0 || target === undefined) return;
            perform([pinEntryOp(layout, entry.key, target, down ? "after" : "before")]);
            return;
          }
          const areaId = areaOfKey(layout, entry.key);
          const visible = areaItemsOf(layout, areaId).filter(
            (key) => entryKeys.has(key) && !layout.pins.includes(key),
          );
          const at = visible.indexOf(entry.key);
          const target = visible[at + (down ? 1 : -1)];
          if (at < 0 || target === undefined) return;
          perform([moveEntryOp(layout, entry.key, areaId, target, down ? "after" : "before")]);
          return;
        }
        event.preventDefault();
        moveFocus(event, down ? 1 : -1);
        return;
      }
      if (event.key === "F2") {
        if (!canRenameEntry(entry)) return;
        event.preventDefault();
        startRenameEntry(entry);
        return;
      }
      if (event.key === "Enter" && event.target === event.currentTarget) {
        event.preventDefault();
        const button = event.currentTarget.querySelector<HTMLButtonElement>(".bear-side-row-main");
        button?.click();
      }
    },
    [entryKeys, layout, perform, startRenameEntry],
  );
  const areaKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, areaId: string | null): void => {
      if (isNavControl(event.target)) return;
      const closedId = areaId ?? LOOSE_AREA_ID;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const down = event.key === "ArrowDown";
        if (event.altKey) {
          if (areaId === null || layout === null) return;
          event.preventDefault();
          const all = layout.areas.map((area) => area.id);
          const at = all.indexOf(areaId);
          const target = all[at + (down ? 1 : -1)];
          if (at < 0 || target === undefined) return;
          perform([moveAreaOp(layout, areaId, target, down ? "after" : "before")]);
          return;
        }
        event.preventDefault();
        if (event.target === event.currentTarget) moveFocus(event, down ? 1 : -1);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        if (event.key === "ArrowLeft" && !closed.isClosed(closedId)) closed.toggle(closedId);
        if (event.key === "ArrowRight" && closed.isClosed(closedId)) closed.open(closedId);
        return;
      }
      if (event.key === "F2") {
        if (areaId === null) return;
        event.preventDefault();
        startRenameArea(areaId);
        return;
      }
      if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) {
        event.preventDefault();
        closed.toggle(closedId);
      }
    },
    [closed, layout, perform, startRenameArea],
  );
  return { rowKeyDown, areaKeyDown };
}

