import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { CanvasDoc, CanvasPatch } from "@shared/canvas-doc.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import {
  expandStackLayout,
  findStacks,
  type CanvasStack,
  type CardMove,
  type CardRect,
} from "../../core/canvas/stack.js";
import { hasOverlap, tidyCards } from "../../core/canvas/tidy.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { fitAll, type CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import { prefersReducedMotion } from "../../core/motion/index.js";
import { viewportSize } from "./canvas-view-parts.js";

const MOVE_TRANSITION_MS = 220;
const VIEW_PAD = 40;

export interface CanvasPageStackActions {
  stacks: CanvasStack[];
  tidyDisabled: boolean;
  movingIds: ReadonlySet<string>;
  expandStack: (stack: CanvasStack) => void;
  tidy: () => void;
}

export function useCanvasPageStackActions({
  doc,
  apply,
  sizes,
  showToast,
  clearToast,
  getView,
  setView,
  viewportRef,
}: {
  doc: CanvasDoc;
  apply: CanvasDocStore["apply"];
  sizes: ReadonlyMap<string, CanvasSize>;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
  clearToast: () => void;
  getView: () => CanvasView;
  setView: (view: CanvasView) => void;
  viewportRef: RefObject<HTMLDivElement | null>;
}): CanvasPageStackActions {
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const cards = useMemo<CardRect[]>(
    () =>
      doc.nodes.map((node) => {
        const size = sizes.get(node.id);
        return {
          id: node.id,
          x: node.x,
          y: node.y,
          w: size?.w ?? node.width,
          h: size?.h ?? node.height,
        };
      }),
    [doc.nodes, sizes],
  );
  const order = useMemo(() => doc.nodes.map((node) => node.id), [doc.nodes]);
  const stacks = useMemo(() => findStacks(cards, order), [cards, order]);
  const overlap = useMemo(() => hasOverlap(cards), [cards]);
  const [movingIds, setMovingIds] = useState<ReadonlySet<string>>(() => new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  const markMoving = useCallback((ids: readonly string[]): void => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (ids.length === 0 || prefersReducedMotion()) {
      setMovingIds(new Set());
      return;
    }
    setMovingIds(new Set(ids));
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setMovingIds(new Set());
    }, MOVE_TRANSITION_MS);
  }, []);

  const applyMoves = useCallback(
    (moves: readonly CardMove[], message: string): void => {
      const applied = moves.flatMap((move) => {
        const from = { x: Math.round(move.from.x), y: Math.round(move.from.y) };
        const to = { x: Math.round(move.to.x), y: Math.round(move.to.y) };
        if (from.x === to.x && from.y === to.y) return [];
        return [{ id: move.id, from, to }];
      });
      if (applied.length === 0) return;
      markMoving(applied.map((move) => move.id));
      const patch: CanvasPatch = {
        setNodes: applied.map((move) => ({ id: move.id, x: move.to.x, y: move.to.y })),
      };
      apply(patch);
      showToast(message, () => {
        const current = docRef.current;
        const restore = applied.flatMap((move) => {
          const node = current.nodes.find((entry) => entry.id === move.id);
          if (node === undefined) return [];
          if (node.x !== move.to.x || node.y !== move.to.y) return [];
          return [{ id: move.id, x: move.from.x, y: move.from.y }];
        });
        if (restore.length === 0) {
          clearToast();
          return;
        }
        markMoving(restore.map((move) => move.id));
        apply({ setNodes: restore });
        clearToast();
      });
    },
    [apply, clearToast, markMoving, showToast],
  );

  const expandStack = useCallback(
    (stack: CanvasStack): void => {
      const layout = expandStackLayout(stack, cards);
      const viewport = viewportSize(viewportRef.current);
      if (viewport.w > 0 && viewport.h > 0 && layout.rects.length > 0) {
        const view = getView();
        const visible = layout.rects.every((rect) => {
          const left = rect.x * view.scale + view.x;
          const top = rect.y * view.scale + view.y;
          const right = left + rect.w * view.scale;
          const bottom = top + rect.h * view.scale;
          return (
            left >= VIEW_PAD &&
            top >= VIEW_PAD &&
            right <= viewport.w - VIEW_PAD &&
            bottom <= viewport.h - VIEW_PAD
          );
        });
        if (!visible) setView(fitAll(layout.rects, viewport, VIEW_PAD));
      }
      applyMoves(layout.moves, canvasStrings.expandDone(stack.members.length));
    },
    [applyMoves, cards, getView, setView, viewportRef],
  );

  const tidy = useCallback((): void => {
    const result = tidyCards(cards);
    applyMoves(result.moves, canvasStrings.tidyDone(result.moves.length));
  }, [applyMoves, cards]);

  return { stacks, tidyDisabled: !overlap, movingIds, expandStack, tidy };
}
