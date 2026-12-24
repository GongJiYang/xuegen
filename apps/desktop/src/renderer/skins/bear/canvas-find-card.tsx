import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { MaterialSource } from "@shared/material.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import {
  ackFindSettle,
  dismissFind,
  getFindEntries,
  moveFind,
  setFindHeight,
  useFindVersion,
  type FindEntryState,
} from "../../core/canvas/find-store.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import { FIND_CARD_WIDTH, findCardMaxHeight, findSubtitleOf } from "../../core/canvas/find-view.js";
import type { MaterialPlaceOutcome } from "./canvas-material-add.js";
import { FindBody } from "./canvas-find-body.js";

function FindCard({
  entry,
  docNodes,
  view,
  maxHeight,
  viewScale,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
  onOpenPasteUrl,
  onReveal,
}: {
  entry: FindEntryState;
  docNodes: readonly CanvasDocNode[];
  view: CanvasView;
  maxHeight: number;
  viewScale: number;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (
    entryKey: string,
    source: MaterialSource,
    title: string,
  ) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
  onOpenPasteUrl: () => void;
  onReveal: (entryKey: string, height: number) => void;
}): JSX.Element {
  const cardRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  useLayoutEffect(() => {
    const element = cardRef.current;
    if (element === null) return;
    const raw = element.offsetHeight || element.getBoundingClientRect().height;
    if (raw <= 0) return;
    const height = Math.min(raw, maxHeight);
    setFindHeight(entry.key, height);
    if (entry.settleSeq > entry.ackedSeq) {
      onReveal(entry.key, height);
      ackFindSettle(entry.key, entry.settleSeq);
    }
  });
  useEffect(() => {
    const element = cardRef.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const raw = element.offsetHeight || element.getBoundingClientRect().height;
      if (raw > 0) setFindHeight(entry.key, Math.min(raw, maxHeight));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [entry.key, maxHeight]);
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
      ref={cardRef}
      style={{ maxHeight }}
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
        <div className="bear-find-title">
          <span className="bear-find-star" aria-hidden="true">
            {findStrings.star}
          </span>{" "}
          {findStrings.headerText}
        </div>
        <div className="bear-find-sub" title={subtitle}>
          {subtitle}
        </div>
      </header>
      <FindBody
        entry={entry}
        docNodes={docNodes}
        view={view}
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
  docNodes,
  view,
  far,
  viewScale,
  viewportRef,
  visibleInsets,
  onGoToNode,
  onPlaceItem,
  onConnectFlow,
  onReveal,
  onOpenPasteUrl,
}: {
  canvasId: string;
  docNodes: readonly CanvasDocNode[];
  view: CanvasView;
  far: boolean;
  viewScale: number;
  viewportRef: RefObject<HTMLDivElement | null>;
  visibleInsets: CanvasInsets;
  onGoToNode: (nodeId: string) => void;
  onPlaceItem: (
    entryKey: string,
    source: MaterialSource,
    title: string,
  ) => Promise<MaterialPlaceOutcome>;
  onConnectFlow: (sourceId: string | null, targetId: string) => void;
  onReveal: (entryKey: string, height: number) => void;
  onOpenPasteUrl: () => void;
}): JSX.Element {
  const version = useFindVersion();
  void version;
  const [viewportHeight, setViewportHeight] = useState(0);
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => setViewportHeight(element.clientHeight);
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef]);
  const maxHeight = findCardMaxHeight({
    viewportHeight,
    insets: visibleInsets,
    scale: viewScale,
  });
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
            <div className="bear-find-far">
              <span className="bear-find-star" aria-hidden="true">
                {findStrings.star}
              </span>{" "}
              {findStrings.farText(entry.items.length)}
            </div>
          ) : (
            <FindCard
              entry={entry}
              docNodes={docNodes}
              view={view}
              maxHeight={maxHeight}
              viewScale={viewScale}
              onGoToNode={onGoToNode}
              onPlaceItem={onPlaceItem}
              onConnectFlow={onConnectFlow}
              onOpenPasteUrl={onOpenPasteUrl}
              onReveal={onReveal}
            />
          )}
        </div>
      ))}
    </>
  );
}
