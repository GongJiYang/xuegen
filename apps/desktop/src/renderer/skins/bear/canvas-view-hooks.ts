import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { prefersReducedMotion } from "../../core/motion/index.js";
import { panBy, SCALE_MIN, zoomAt } from "../../core/lesson-canvas/viewport.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { CANVAS_UI_SELECTOR, isInteractiveTarget } from "./canvas-events.js";

export interface CanvasSizing {
  sizes: ReadonlyMap<string, CanvasSize>;
  paragraphTops: ReadonlyMap<string, readonly number[]>;
  measure: (id: string, element: HTMLElement) => void;
}

export function useCanvasSizing(): CanvasSizing {
  const [sizes, setSizes] = useState<ReadonlyMap<string, CanvasSize>>(() => new Map());
  const [paragraphTops, setParagraphTops] = useState<ReadonlyMap<string, readonly number[]>>(
    () => new Map(),
  );
  const sizesRef = useRef<Map<string, CanvasSize>>(new Map());
  const measure = useCallback((id: string, element: HTMLElement) => {
    const node = element.querySelector<HTMLElement>(".bear-node") ?? element;
    const w = node.offsetWidth || element.offsetWidth;
    const h = node.offsetHeight || element.offsetHeight;
    if (w === 0 && h === 0) return;
    const current = sizesRef.current.get(id);
    if (current !== undefined && current.w === w && current.h === h) return;
    sizesRef.current.set(id, { w, h });
    setSizes((previous) => {
      const previousSize = previous.get(id);
      if (previousSize !== undefined && previousSize.w === w && previousSize.h === h) return previous;
      const next = new Map(previous);
      next.set(id, { w, h });
      return next;
    });
    const paragraphs = Array.from(element.querySelectorAll<HTMLElement>("[data-para]"));
    if (paragraphs.length === 0) return;
    const tops = paragraphs.map((paragraph) => paragraph.offsetTop);
    setParagraphTops((previous) => {
      const previousTops = previous.get(id);
      if (
        previousTops !== undefined &&
        previousTops.length === tops.length &&
        previousTops.every((value, index) => value === tops[index])
      ) {
        return previous;
      }
      const next = new Map(previous);
      next.set(id, tops);
      return next;
    });
  }, []);
  return { sizes, paragraphTops, measure };
}

export function useCanvasWheel(
  viewportRef: RefObject<HTMLDivElement | null>,
  live: LiveView,
  minScale = SCALE_MIN,
): void {
  const { get, set } = live;
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent): void => {
      if (!(event.target instanceof Element) || !element.contains(event.target)) return;
      if (isInteractiveTarget(event.target)) return;
      if (event.target.closest(CANVAS_UI_SELECTOR) !== null) return;
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        set(zoomAt(get(), Math.exp(-event.deltaY * 0.01), point, minScale));
        return;
      }
      set(panBy(get(), -event.deltaX, -event.deltaY));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [viewportRef, get, set, minScale]);
}

function nFromCardId(id: string): number | null {
  if (!id.startsWith("card:")) return null;
  const n = Number(id.slice("card:".length));
  return Number.isFinite(n) ? n : null;
}

export function cardNOfNode(
  node: CanvasNodeView,
  byId: ReadonlyMap<string, CanvasNodeView>,
): number | null {
  if (node.kind === "card") return node.card.card.n;
  if (node.kind === "ask" || node.kind === "question") return nFromCardId(node.cardId);
  if (node.kind === "note") {
    const seen = new Set<string>();
    let parent = node.note.parent;
    while (parent !== null && !seen.has(parent)) {
      seen.add(parent);
      const entry = byId.get(parent);
      if (entry === undefined) return nFromCardId(parent);
      if (entry.kind === "card") return entry.card.card.n;
      if (entry.kind === "ask" || entry.kind === "question") return nFromCardId(entry.cardId);
      parent = entry.kind === "note" ? entry.note.parent : null;
    }
  }
  return null;
}

export function useCanvasFlash(): { flash: string | null; flashNode: (id: string) => void } {
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  const flashNode = useCallback((id: string) => {
    if (prefersReducedMotion()) return;
    if (timer.current !== null) clearTimeout(timer.current);
    setFlash(id);
    timer.current = setTimeout(() => {
      setFlash(null);
      timer.current = null;
    }, 900);
  }, []);
  return { flash, flashNode };
}

export function useCanvasFocusCard(
  selected: string | null,
  nodesById: ReadonlyMap<string, CanvasNodeView>,
  focus: (n: number) => void,
): void {
  useEffect(() => {
    if (selected === null) return;
    const node = nodesById.get(selected);
    if (node === undefined) return;
    const n = cardNOfNode(node, nodesById);
    if (n !== null) focus(n);
  }, [selected, nodesById, focus]);
}

export interface CanvasActions {
  openAsk(card: ArticleCard, paragraph: number): void;
  closeAsk(cardN: number, paragraph: number): void;
  onSlotClick(event: ReactMouseEvent<HTMLDivElement>): void;
  onEditNote(id: string, text: string): void;
  onRemove(id: string): void;
}

export function useCanvasActions({
  dispatch,
  setOpen,
  setSelected,
  setPendingFocus,
  setFocusTextarea,
}: {
  dispatch: (action: CanvasAction) => void;
  setOpen: Dispatch<SetStateAction<ReadonlySet<string>>>;
  setSelected: Dispatch<SetStateAction<string | null>>;
  setPendingFocus: Dispatch<SetStateAction<string | null>>;
  setFocusTextarea: Dispatch<SetStateAction<string | null>>;
}): CanvasActions {
  const openAsk = useCallback(
    (card: ArticleCard, paragraph: number): void => {
      const key = `${card.card.n}:${paragraph}`;
      setOpen((previous) => {
        if (previous.has(key)) return previous;
        const next = new Set(previous);
        next.add(key);
        return next;
      });
      const id = `ask:${card.card.n}:${paragraph}`;
      setSelected(id);
      setPendingFocus(id);
      setFocusTextarea(id);
    },
    [setOpen, setSelected, setPendingFocus, setFocusTextarea],
  );
  const closeAsk = useCallback(
    (cardN: number, paragraph: number): void => {
      const key = `${cardN}:${paragraph}`;
      setOpen((previous) => {
        if (!previous.has(key)) return previous;
        const next = new Set(previous);
        next.delete(key);
        return next;
      });
      const id = `ask:${cardN}:${paragraph}`;
      setSelected((previous) => (previous === id ? null : previous));
    },
    [setOpen, setSelected],
  );
  const onSlotClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("button, a, input, textarea, select") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      if (slot?.dataset.nodeSlot !== undefined) setSelected(slot.dataset.nodeSlot);
    },
    [setSelected],
  );
  const onEditNote = useCallback(
    (id: string, text: string): void => dispatch({ type: "edit-note", id, text }),
    [dispatch],
  );
  const onRemove = useCallback(
    (id: string): void => dispatch({ type: "remove", id }),
    [dispatch],
  );
  return { openAsk, closeAsk, onSlotClick, onEditNote, onRemove };
}
