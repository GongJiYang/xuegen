import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type RefObject,
} from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasEdgeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasRect } from "../../core/lesson-canvas/viewport.js";
import { edgeSpotPath } from "../../core/lesson-canvas/edges.js";
import { createEdgeFocus, type EdgeFocus } from "../../core/canvas/edge-focus.js";

const ENTER_MS = 150;
const LEAVE_MS = 120;

function normalizeEdgeId(id: string): string {
  return id.startsWith("link:") ? id.slice("link:".length) : id;
}

function edgeIdOfTarget(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const holder = target.closest<HTMLElement>("[data-edge-id]");
  if (holder === null) return null;
  const raw = holder.dataset.edgeId;
  if (raw === undefined || raw === "") return null;
  return normalizeEdgeId(raw);
}

function tagEdgeIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const holder = target.closest<HTMLElement>(".bear-canvas-edge-tag[data-edge-id], .bear-card-link[data-edge-id]");
  if (holder === null) return null;
  const raw = holder.dataset.edgeId;
  if (raw === undefined || raw === "") return null;
  return normalizeEdgeId(raw);
}

function focusEdgeIdOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const holder = target.closest<HTMLElement>(".bear-canvas-edge-tag[data-edge-id], .bear-card-link[data-edge-id]");
  if (holder === null) return null;
  let visible = false;
  try {
    visible = holder.matches(":focus-visible");
  } catch {
    visible = true;
  }
  if (!visible) return null;
  const raw = holder.dataset.edgeId;
  if (raw === undefined || raw === "") return null;
  return normalizeEdgeId(raw);
}

export interface CanvasEdgeSpotlightProps {
  viewportRef: RefObject<HTMLDivElement | null>;
  edges: readonly CanvasEdgeView[];
  pointOf: (id: string) => CanvasPoint | undefined;
  sizes: ReadonlyMap<string, CanvasSize>;
  selectedLink: string | null;
  onClearPin: () => void;
}

export function CanvasEdgeSpotlight({
  viewportRef,
  edges,
  pointOf,
  sizes,
  selectedLink,
  onClearPin,
}: CanvasEdgeSpotlightProps): JSX.Element {
  const [hoverId, setHoverId] = useState<string | null>(null);
  const focusRef = useRef<EdgeFocus | null>(null);
  const edgeMap = useMemo(() => {
    const map = new Map<string, CanvasEdgeView>();
    for (const edge of edges) map.set(normalizeEdgeId(edge.id), edge);
    return map;
  }, [edges]);
  const edgeMapRef = useRef(edgeMap);
  const pointOfRef = useRef(pointOf);
  const sizesRef = useRef(sizes);
  const selectedLinkRef = useRef(selectedLink);
  const onClearPinRef = useRef(onClearPin);

  const isValid = (id: string): boolean => {
    const edge = edgeMapRef.current.get(id);
    if (edge === undefined) return false;
    if (pointOfRef.current(edge.from) === undefined || pointOfRef.current(edge.to) === undefined) return false;
    return sizesRef.current.has(edge.from) && sizesRef.current.has(edge.to);
  };

  useEffect(() => {
    edgeMapRef.current = edgeMap;
    pointOfRef.current = pointOf;
    sizesRef.current = sizes;
    selectedLinkRef.current = selectedLink;
    onClearPinRef.current = onClearPin;
  }, [edgeMap, pointOf, sizes, selectedLink, onClearPin]);

  useEffect(() => {
    const focus = createEdgeFocus({
      enterMs: ENTER_MS,
      leaveMs: LEAVE_MS,
      isBusy: () => {
        const root = viewportRef.current;
        if (root === null) return false;
        return root.hasAttribute("data-moving") || root.hasAttribute("data-panning");
      },
      onChange: setHoverId,
    });
    focusRef.current = focus;
    return () => {
      focus.dispose();
      focusRef.current = null;
    };
  }, [viewportRef]);

  useEffect(() => {
    const root = viewportRef.current;
    if (root === null) return;
    const onOver = (event: PointerEvent): void => {
      if (event.buttons !== 0) return;
      if (selectedLinkRef.current !== null) return;
      const id = edgeIdOfTarget(event.target);
      if (id === null || !isValid(id)) return;
      focusRef.current?.over(id);
    };
    const onOut = (event: PointerEvent): void => {
      if (selectedLinkRef.current !== null) return;
      const fromId = edgeIdOfTarget(event.target);
      if (fromId === null) return;
      const relatedId = edgeIdOfTarget(event.relatedTarget);
      if (relatedId === fromId) return;
      if (relatedId !== null) {
        if (isValid(relatedId)) focusRef.current?.over(relatedId);
        else focusRef.current?.out();
        return;
      }
      focusRef.current?.out();
    };
    const onDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bear-canvas-handle") !== null) {
        onClearPinRef.current();
        focusRef.current?.cancel();
        return;
      }
      if (target.closest("[data-edge-id]") === null) focusRef.current?.cancel();
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (selectedLinkRef.current !== null) return;
      const id = focusEdgeIdOf(event.target);
      if (id === null || !isValid(id)) return;
      focusRef.current?.over(id);
    };
    const onFocusOut = (event: FocusEvent): void => {
      if (selectedLinkRef.current !== null) return;
      const fromId = tagEdgeIdOf(event.target);
      if (fromId === null) return;
      const relatedId = tagEdgeIdOf(event.relatedTarget);
      if (relatedId === fromId) return;
      if (relatedId !== null) {
        if (isValid(relatedId)) focusRef.current?.over(relatedId);
        else focusRef.current?.out();
        return;
      }
      focusRef.current?.out();
    };
    root.addEventListener("pointerover", onOver);
    root.addEventListener("pointerout", onOut);
    root.addEventListener("pointerdown", onDown, true);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    return () => {
      root.removeEventListener("pointerover", onOver);
      root.removeEventListener("pointerout", onOut);
      root.removeEventListener("pointerdown", onDown, true);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [viewportRef]);

  useEffect(() => {
    if (selectedLink === null) return;
    focusRef.current?.cancel();
  }, [selectedLink]);

  useEffect(() => {
    if (hoverId === null) return;
    if (isValid(hoverId)) return;
    focusRef.current?.cancel();
  }, [hoverId, edgeMap, pointOf, sizes]);

  useEffect(() => {
    if (selectedLink === null) return;
    if (isValid(selectedLink)) return;
    onClearPinRef.current();
  }, [selectedLink, edgeMap, pointOf, sizes]);

  const pinned = selectedLink;
  const candidateId = pinned ?? hoverId;
  const current = useMemo(() => {
    if (candidateId === null) return null;
    const edge = edgeMap.get(candidateId);
    if (edge === undefined) return null;
    const fromPoint = pointOf(edge.from);
    const toPoint = pointOf(edge.to);
    const fromSize = sizes.get(edge.from);
    const toSize = sizes.get(edge.to);
    if (fromPoint === undefined || toPoint === undefined) return null;
    if (fromSize === undefined || toSize === undefined) return null;
    const from: CanvasRect = { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h };
    const to: CanvasRect = { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h };
    return { id: candidateId, edge, from, to, d: edgeSpotPath(from, to) };
  }, [candidateId, edgeMap, pointOf, sizes]);

  useLayoutEffect(() => {
    const root = viewportRef.current;
    if (root === null) return;
    if (current === null) {
      delete root.dataset.edgeFocus;
      return;
    }
    root.dataset.edgeFocus = "";
    const slots: HTMLElement[] = [];
    const markSlot = (nodeId: string, role: "from" | "to"): void => {
      const slot = root.querySelector<HTMLElement>(`[data-node-slot="${nodeId}"]`);
      if (slot === null) return;
      slot.dataset.edgeEnd = role;
      if (current.edge.color !== null) {
        slot.style.setProperty("--nc", `var(--canvas-${current.edge.color})`);
      }
      slots.push(slot);
    };
    markSlot(current.edge.from, "from");
    markSlot(current.edge.to, "to");
    const tags: HTMLElement[] = [];
    for (const tag of root.querySelectorAll<HTMLElement>(".bear-canvas-edge-tag[data-edge-id]")) {
      const raw = tag.dataset.edgeId;
      if (raw === undefined || normalizeEdgeId(raw) !== current.id) continue;
      tag.dataset.edgeOn = "";
      tags.push(tag);
    }
    return () => {
      delete root.dataset.edgeFocus;
      for (const slot of slots) {
        delete slot.dataset.edgeEnd;
        slot.style.removeProperty("--nc");
      }
      for (const tag of tags) delete tag.dataset.edgeOn;
    };
  }, [viewportRef, current]);

  const spotStyle =
    current !== null && current.edge.color !== null
      ? ({ "--nc": `var(--canvas-${current.edge.color})` } as CSSProperties)
      : undefined;

  return (
    <>
      {current !== null && (
        <svg
          key={current.id}
          className="bear-canvas-spot"
          aria-hidden="true"
          data-pinned={pinned !== null ? "" : undefined}
          style={spotStyle}
        >
          <path className="bear-canvas-spot-line" pathLength={100} d={current.d} />
          {pinned !== null && <path className="bear-canvas-spot-dot" pathLength={100} d={current.d} />}
          <path
            className="bear-canvas-edge-hit"
            data-edge-id={current.edge.id}
            data-link-id={current.id}
            d={current.d}
          />
        </svg>
      )}
    </>
  );
}
