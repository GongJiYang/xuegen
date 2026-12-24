import {
  useRef,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { MaterialSource } from "@shared/material.js";
import {
  dismissFind,
  getFindEntries,
  moveFind,
  useFindVersion,
  type FindEntryState,
} from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { FIND_CARD_WIDTH, findSubtitleOf } from "../../core/canvas/find-view.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";
import { FindBody } from "./canvas-find-body.js";

function FindCard({
  entry,
  viewScale,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
  onOpenPasteUrl,
}: {
  entry: FindEntryState;
  viewScale: number;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (source: MaterialSource, title: string, start: CanvasPoint) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
  onOpenPasteUrl: () => void;
}): JSX.Element {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const element = event.currentTarget;
    if (typeof element.setPointerCapture === "function") element.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: entry.x,
      originY: entry.y,
    };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const scale = viewScale > 0 ? viewScale : 1;
    moveFind(
      entry.key,
      drag.originX + (event.clientX - drag.startX) / scale,
      drag.originY + (event.clientY - drag.startY) / scale,
    );
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    dragRef.current = null;
    const element = event.currentTarget;
    if (typeof element.releasePointerCapture === "function") element.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    dismissFind(entry.key);
  };
  const subtitle = findSubtitleOf(entry);
  return (
    <section
      className="bear-find"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <header
        className="bear-find-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <div className="bear-find-title">{findStrings.header}</div>
        <div className="bear-find-sub" title={subtitle}>
          {subtitle}
        </div>
      </header>
      <FindBody
        entry={entry}
        onGoToNode={onGoToNode}
        onPlaceItem={onPlaceItem}
        onConnectFlow={onConnectFlow}
        onOpenPasteUrl={onOpenPasteUrl}
      />
    </section>
  );
}

export function CanvasFindCards({
  canvasId,
  far,
  viewScale,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
  onOpenPasteUrl,
}: {
  canvasId: string;
  far: boolean;
  viewScale: number;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (source: MaterialSource, title: string, start: CanvasPoint) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
  onOpenPasteUrl: () => void;
}): JSX.Element {
  const version = useFindVersion();
  void version;
  const entries = getFindEntries().filter((entry) => entry.canvasId === canvasId);
  return (
    <>
      {entries.map((entry) => (
        <div
          key={entry.key}
          className="bear-canvas-slot bear-find-slot"
          data-find-card={entry.key}
          data-find-slot={entry.key}
          style={{ left: entry.x, top: entry.y, width: FIND_CARD_WIDTH }}
        >
          {far ? (
            <div className="bear-find-far">{findStrings.far(entry.items.length)}</div>
          ) : (
            <FindCard
              entry={entry}
              viewScale={viewScale}
              onGoToNode={onGoToNode}
              onPlaceItem={onPlaceItem}
              onConnectFlow={onConnectFlow}
              onOpenPasteUrl={onOpenPasteUrl}
            />
          )}
        </div>
      ))}
    </>
  );
}
