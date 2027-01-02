import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type RefObject,
} from "react";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { CANVAS_COLORS, type CanvasColor, type CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { NodeToolPlacement } from "../../core/canvas/node-tool-place.js";
import { colorNodesPatch } from "../../core/canvas/multi-select-patch.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { removeNodesPatch } from "../../core/canvas/undo-step.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { undoToastStep } from "./canvas-page-undo.js";
import {
  measureCanvasToolEnvironment,
  measureCanvasToolSize,
} from "./canvas-page-tool-place.js";
import {
  commonColorOf,
  placeMultiTool,
  screenRectOf,
  useCanvasMultiEvents,
  type MultiLatest,
} from "./canvas-page-multi-select.js";

const SWATCHES: readonly (CanvasColor | null)[] = [...CANVAS_COLORS, null];

interface MeasuredMulti {
  key: string;
  placement: NodeToolPlacement | null;
}

export interface CanvasPageMultiSetup {
  nodes: readonly CanvasPageNode[];
  viewportRef: RefObject<HTMLDivElement | null>;
  selectedIds: readonly string[];
  setSelectedIds: (ids: readonly string[]) => void;
  live: { committed: CanvasView };
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  visibleInsets: CanvasInsets;
  title: string;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
}

export interface CanvasPageMultiProps {
  canvasId: string;
  doc: CanvasDoc;
  store: CanvasDocStore;
  setup: CanvasPageMultiSetup;
  viewOnly: boolean;
}

export function CanvasPageMulti({
  canvasId,
  doc,
  store,
  setup,
  viewOnly,
}: CanvasPageMultiProps): JSX.Element | null {
  const { nodes, viewportRef, selectedIds, setSelectedIds, live, positions, sizes, visibleInsets, title, showToast, clearToast } = setup;
  const view = live.committed;
  const tagRef = useRef<HTMLDivElement | null>(null);
  const latestRef = useRef<MultiLatest>({ doc, nodes, store, selectedIds, setSelectedIds, viewOnly });
  const openRef = useRef(false);
  const measuredRef = useRef<string | null>(null);
  const [openState, setOpenState] = useState(false);
  const [measured, setMeasured] = useState<MeasuredMulti | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const setOpen = useCallback((next: boolean): void => {
    openRef.current = next;
    setOpenState(next);
  }, []);

  useEffect(() => {
    latestRef.current = { doc, nodes, store, selectedIds, setSelectedIds, viewOnly };
  });

  useEffect(() => {
    if (selectedIds.length < 2 && openRef.current) setOpen(false);
  }, [selectedIds.length, setOpen]);

  useEffect(() => {
    if (viewOnly) {
      if (selectedIds.length > 0) setSelectedIds([]);
      return;
    }
    if (selectedIds.length === 0) return;
    const present = new Set(nodes.map((entry) => entry.id));
    const next = selectedIds.filter((id) => present.has(id));
    if (next.length !== selectedIds.length) setSelectedIds(next);
  }, [nodes, selectedIds, setSelectedIds, viewOnly]);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => {
      setViewportWidth(element.clientWidth);
      setViewportHeight(element.clientHeight);
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [viewportRef]);

  const deleteSelected = useCallback((): void => {
    const latest = latestRef.current;
    const ids = latest.selectedIds;
    if (ids.length < 2) return;
    const stepId = latest.store.applyStep(removeNodesPatch(latest.doc, ids), "remove");
    const undo =
      stepId === null
        ? undefined
        : (): void => {
            const current = latestRef.current;
            undoToastStep({
              undoStep: current.store.undoStep,
              stepId,
              showToast,
              clearToast,
            });
          };
    latest.setSelectedIds([]);
    setOpen(false);
    showToast(canvasStrings.multiRemoved(ids.length), undo);
    viewportRef.current?.focus({ preventScroll: true });
  }, [clearToast, setOpen, showToast, viewportRef]);

  useCanvasMultiEvents({ canvasId, viewportRef, latestRef, openRef, setOpen, deleteSelected });

  const handleColor = (color: CanvasColor | null): void => {
    const latest = latestRef.current;
    const patch = colorNodesPatch(latest.doc, latest.selectedIds, color);
    if (patch.setNodes === undefined || patch.setNodes.length === 0) return;
    latest.store.applyStep(patch, "color");
  };

  const active = selectedIds.length >= 2 && !viewOnly;
  const cardRect = active ? screenRectOf(selectedIds, positions, sizes, view) : null;
  const cardLeft = cardRect?.left ?? null;
  const cardTop = cardRect?.top ?? null;
  const cardRight = cardRect?.right ?? null;
  const cardBottom = cardRect?.bottom ?? null;
  const cardKey = cardLeft === null ? "none" : `${cardLeft},${cardTop},${cardRight},${cardBottom}`;
  const placementKey = active
    ? `${canvasId}|${selectedIds.join("\u0000")}|${cardKey}|${openState ? 1 : 0}|${viewportWidth}|${viewportHeight}|${visibleInsets.bottom}|${title}`
    : null;

  useLayoutEffect(() => {
    if (placementKey === null) return;
    if (measuredRef.current === placementKey) return;
    const element = viewportRef.current;
    const tag = tagRef.current;
    if (element === null || tag === null) return;
    const environment = measureCanvasToolEnvironment(
      element,
      viewportWidth,
      viewportHeight,
      visibleInsets.bottom,
    );
    const tool = measureCanvasToolSize(tag);
    if (tool === null) return;
    const card =
      cardLeft === null || cardTop === null || cardRight === null || cardBottom === null
        ? null
        : { left: cardLeft, top: cardTop, right: cardRight, bottom: cardBottom };
    const placement = placeMultiTool({
      card,
      tool,
      canvas: { w: viewportWidth, h: viewportHeight },
      visible: environment.visible,
      topRow: environment.topRow,
      belowAvoid: environment.belowAvoid,
    });
    measuredRef.current = placementKey;
    setMeasured({ key: placementKey, placement });
  }, [
    placementKey,
    cardLeft,
    cardTop,
    cardRight,
    cardBottom,
    viewportWidth,
    viewportHeight,
    visibleInsets.bottom,
    viewportRef,
  ]);

  if (!active) return null;
  const placement = measured !== null && measured.key === placementKey ? measured.placement : null;
  const pending = measured === null || measured.key !== placementKey || placement === null;
  const commonColor = commonColorOf(doc, selectedIds);

  return (
    <div
      ref={tagRef}
      className="bear-float bear-canvas-multi"
      style={{
        left: placement?.left ?? 0,
        top: placement?.top ?? 0,
        ...(pending ? { visibility: "hidden" as const } : {}),
      }}
    >
      <button
        type="button"
        className="bear-float-btn bear-canvas-multi-toggle"
        aria-expanded={openState}
        onClick={() => setOpen(!openRef.current)}
      >
        {openState ? canvasStrings.multiSelected(selectedIds.length) : canvasStrings.multiSelectedMore(selectedIds.length)}
      </button>
      {openState && (
        <>
          <span className="bear-float-sep" />
          {SWATCHES.map((color) => (
            <button
              key={color ?? "none"}
              type="button"
              className="bear-canvas-sw"
              style={{ "--c": color === null ? "transparent" : `var(--canvas-${color})` } as CSSProperties}
              aria-label={color === null ? canvasStrings.noColor : canvasStrings.colorNames[color]}
              aria-pressed={commonColor !== undefined && commonColor === color}
              onClick={() => handleColor(color)}
            />
          ))}
          <span className="bear-float-sep" />
          <button type="button" className="bear-float-btn bear-canvas-multi-del" onClick={deleteSelected}>
            {canvasStrings.remove}
          </button>
        </>
      )}
    </div>
  );
}
