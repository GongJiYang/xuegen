import { useEffect, useState, type JSX, type RefObject } from "react";
import type { CanvasColor, CanvasLink, CanvasNote, CanvasPoint, CanvasState, NoteShape } from "@shared/lesson-canvas.js";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import { pageLinks, pageNodes } from "../../core/canvas/page-model.js";
import { CanvasLinkTool, type CanvasLinkToolAnchor } from "./canvas-link-tool.js";
import { CanvasNodeTool, type CanvasNodeToolAnchor, type CanvasNodeToolNode } from "./canvas-node-tool.js";

function nodeAnchorOf(
  id: string,
  point: CanvasPoint,
  size: CanvasSize | undefined,
  width: number | undefined,
  viewportWidth: number,
  view: CanvasView,
): CanvasNodeToolAnchor {
  const scale = view.scale;
  const nodeWidth = (size?.w ?? width ?? 340) * scale;
  const center = point.x * scale + view.x + nodeWidth / 2;
  const maxLeft = Math.max(160, viewportWidth - 160);
  return {
    left: Math.min(Math.max(center, 160), maxLeft),
    top: Math.max(point.y * scale + view.y, 52),
  };
}

function linkAnchorOf(
  link: CanvasLink,
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
  view: CanvasView,
): CanvasLinkToolAnchor | null {
  const fromPoint = positions.get(link.from);
  const toPoint = positions.get(link.to);
  const fromSize = sizes.get(link.from);
  const toSize = sizes.get(link.to);
  if (fromPoint === undefined || toPoint === undefined) return null;
  if (fromSize === undefined || toSize === undefined) return null;
  const mid = edgeMidpoint(
    { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h },
    { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h },
  );
  return { left: mid.x * view.scale + view.x, top: mid.y * view.scale + view.y };
}

function toolNodeOf(id: string, kind: string, note: CanvasNote | null): CanvasNodeToolNode {
  return note === null ? { id, kind } : { id, kind: "note", note };
}

export function CanvasPageTools({
  doc,
  viewportRef,
  selected,
  setSelected,
  selectedLink,
  setSelectedLink,
  positions,
  sizes,
  view,
  state,
  dispatch,
  onRemoveNode,
  onFocusCard,
}: {
  doc: CanvasDoc;
  viewportRef: RefObject<HTMLDivElement | null>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  selectedLink: string | null;
  setSelectedLink: (id: string | null) => void;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  view: CanvasView;
  state: CanvasState;
  dispatch: (action: CanvasAction) => void;
  onRemoveNode: (id: string) => void;
  onFocusCard: (id: string) => void;
}): JSX.Element {
  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || selected === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Enter") {
        const target = event.target;
        if (!(target instanceof Element) || !element.contains(target)) return;
        if (target.closest("input, textarea, select, button, a, [contenteditable], [role='dialog']") !== null) {
          return;
        }
        event.preventDefault();
        onFocusCard(selected);
        return;
      }
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (target.closest("input, textarea, select, [contenteditable], [role='dialog']") !== null) {
        return;
      }
      event.preventDefault();
      onRemoveNode(selected);
      setSelected(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, selected, onRemoveNode, setSelected, onFocusCard]);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || selectedLink === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setSelectedLink(null);
        return;
      }
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (target.closest("input, textarea, select, [contenteditable], [role='dialog']") !== null) {
        return;
      }
      event.preventDefault();
      dispatch({ type: "unlink", id: selectedLink });
      setSelectedLink(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, selectedLink, dispatch, setSelectedLink]);

  const [viewportWidth, setViewportWidth] = useState(0);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null) return;
    const update = (): void => setViewportWidth(element.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewportRef]);

  const selectedEntry = selected === null ? undefined : pageNodes(doc).find((entry) => entry.id === selected);
  const selectedNode = selectedEntry?.doc;
  const selectedNote = selectedEntry?.note ?? null;
  const selectedPoint = selected === null ? undefined : positions.get(selected);
  const selectedSize = selected === null ? undefined : sizes.get(selected);
  const nodeAnchor =
    selectedNode === undefined || selectedPoint === undefined || selected === null
      ? null
      : nodeAnchorOf(selected, selectedPoint, selectedSize, selectedNode.width, viewportWidth, view);
  const color: CanvasColor | null = selected === null ? null : (state.colors[selected] ?? selectedEntry?.color ?? null);

  const handleColor = (next: CanvasColor | null): void => {
    if (selected === null) return;
    dispatch({ type: "color", id: selected, color: next });
  };
  const handleShape = (shape: NoteShape): void => {
    if (selected === null) return;
    dispatch({ type: "shape", id: selected, shape });
  };
  const handleRemove = (): void => {
    if (selected === null) return;
    onRemoveNode(selected);
    setSelected(null);
  };

  const link = selectedLink === null ? undefined : pageLinks(doc).find((entry) => entry.id === selectedLink);
  const linkAnchor = link === undefined ? null : linkAnchorOf(link, positions, sizes, view);
  const far = view.scale <= 0.4;

  return (
    <>
      {!far && selectedNode !== undefined && selected !== null && nodeAnchor !== null && (
        <CanvasNodeTool
          mode="page"
          node={toolNodeOf(selected, selectedNode.xuegen.kind, selectedNode.xuegen.kind === "note" ? selectedNote : null)}
          color={color}
          pinned={false}
          onColor={handleColor}
          onShape={handleShape}
          onRemove={handleRemove}
          anchor={nodeAnchor}
        />
      )}
      {link !== undefined && linkAnchor !== null && (
        <CanvasLinkTool
          key={link.id}
          link={link}
          anchor={linkAnchor}
          onColor={(next) => dispatch({ type: "link-color", id: link.id, color: next })}
          onLabel={(label) => dispatch({ type: "link-label", id: link.id, label })}
          onRemove={() => {
            dispatch({ type: "unlink", id: link.id });
            setSelectedLink(null);
          }}
        />
      )}
    </>
  );
}
