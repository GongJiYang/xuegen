import { useEffect, useState, type JSX, type RefObject } from "react";
import type { CanvasColor, CanvasLink, CanvasNote, CanvasPoint, CanvasState, NoteShape } from "@shared/lesson-canvas.js";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { CanvasInsets, CanvasView } from "../../core/lesson-canvas/viewport.js";
import { startNoteEdit } from "../../core/canvas/note-edit-store.js";
import { pageLinks, pageNodes } from "../../core/canvas/page-model.js";
import {
  aiLinkOther,
  whyBadgeRect,
  whyLineAvoid,
  type WhyAnchorTarget,
  type WhyAvoid,
  type WhyBadgeRect,
} from "../../core/canvas/link-view.js";
import { CanvasLinkTool, type CanvasLinkToolAnchor } from "./canvas-link-tool.js";
import { CanvasLinkWhy } from "./canvas-link-why.js";
import { CanvasNodeTool, type CanvasNodeToolNode } from "./canvas-node-tool.js";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";
import { useCanvasPageToolPlace } from "./canvas-page-tool-place.js";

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

function lineAvoidOf(
  link: CanvasLink,
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
  view: CanvasView,
): WhyAvoid | undefined {
  const fromPoint = positions.get(link.from);
  const toPoint = positions.get(link.to);
  const fromSize = sizes.get(link.from);
  const toSize = sizes.get(link.to);
  if (fromPoint === undefined || toPoint === undefined) return undefined;
  if (fromSize === undefined || toSize === undefined) return undefined;
  return whyLineAvoid({
    from: { x: fromPoint.x, y: fromPoint.y, w: fromSize.w, h: fromSize.h },
    to: { x: toPoint.x, y: toPoint.y, w: toSize.w, h: toSize.h },
    label: link.label,
    view,
  });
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
  onFindNode,
  linkOrigin,
  linkBadge,
  onRemoveLink,
  onRevealLinkNode,
  visibleInsets,
  settledView,
  related,
  onGoRelated,
  onPlacementChange,
  viewOnly = false,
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
  onFindNode?: ((id: string) => void) | undefined;
  linkOrigin: string | null;
  linkBadge: WhyBadgeRect | null;
  onRemoveLink: (id: string) => void;
  onRevealLinkNode: (id: string) => void;
  visibleInsets: CanvasInsets;
  settledView: CanvasView;
  related?: readonly RelatedConcept[] | undefined;
  onGoRelated?: ((nodeId: string) => void) | undefined;
  onPlacementChange?: (() => void) | undefined;
  viewOnly?: boolean | undefined;
}): JSX.Element {
  const selectedEntry = selected === null ? undefined : pageNodes(doc).find((entry) => entry.id === selected);
  const selectedNote = selectedEntry?.note ?? null;
  const far = view.scale <= 0.4;

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || selected === null || viewOnly) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Enter") {
        const target = event.target;
        if (!(target instanceof Element) || !element.contains(target)) return;
        if (target.closest("input, textarea, select, button, a, [contenteditable], [role='dialog']") !== null) {
          return;
        }
        event.preventDefault();
        if (!far && selectedNote !== null) {
          startNoteEdit(selected);
          return;
        }
        onFocusCard(selected);
      }
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (target.closest("input, textarea, select, [contenteditable], [role='dialog'], [data-find-card]") !== null) {
        return;
      }
      event.preventDefault();
      onRemoveNode(selected);
      setSelected(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, selected, onRemoveNode, setSelected, onFocusCard, viewOnly, selectedNote, far]);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || selectedLink === null || viewOnly) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setSelectedLink(null);
        return;
      }
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      if (!(target instanceof Element) || !element.contains(target)) return;
      if (target.closest("input, textarea, select, [contenteditable], [role='dialog'], [data-find-card]") !== null) {
        return;
      }
      const edge = doc.edges.find((entry) => entry.id === selectedLink);
      if (edge?.xuegen.by === "flow") return;
      event.preventDefault();
      if (edge?.xuegen.by === "ai") {
        onRemoveLink(selectedLink);
        return;
      }
      dispatch({ type: "unlink", id: selectedLink });
      setSelectedLink(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, selectedLink, doc, dispatch, setSelectedLink, onRemoveLink, viewOnly]);

  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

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

  const selectedNode = selectedEntry?.doc;
  const selectedPoint = selected === null ? undefined : positions.get(selected);
  const selectedSize = selected === null ? undefined : sizes.get(selected);
  const toolPlace = useCanvasPageToolPlace({
    viewportRef,
    canvasWidth: viewportWidth,
    canvasHeight: viewportHeight,
    view: settledView,
    visibleInsets,
    title: doc.xuegen.title,
    far,
    selected,
    selectedNode,
    selectedNoteShape: selectedNote?.shape ?? null,
    selectedPoint,
    selectedSize,
    selectedLink,
    edges: doc.edges,
    positions,
    sizes,
    related,
    onPlacementChange,
  });
  const nodePending = toolPlace.node.pending;
  const nodeAnchor = nodePending ? { left: 0, top: 0 } : toolPlace.node.placement;
  const linkPending = toolPlace.link.pending;
  const linkToolAnchor = linkPending ? { left: 0, top: 0 } : toolPlace.link.placement;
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
  const aiEdge = selectedLink === null ? undefined : doc.edges.find((entry) => entry.id === selectedLink && entry.xuegen.by === "ai");
  const linkAnchor = link === undefined ? null : linkAnchorOf(link, positions, sizes, view);
  const originPoint = linkOrigin === null ? undefined : positions.get(linkOrigin);
  const badgeTarget: WhyAnchorTarget | null =
    linkOrigin !== null && linkBadge !== null && originPoint !== undefined
      ? { badge: whyBadgeRect({ origin: originPoint, offset: linkBadge, view }) }
      : null;
  const avoid =
    badgeTarget !== null || link === undefined || aiEdge === undefined
      ? undefined
      : lineAvoidOf(link, positions, sizes, view);
  const whyTarget: WhyAnchorTarget | null =
    badgeTarget ??
    (linkAnchor === null
      ? null
      : { mid: { x: linkAnchor.left, y: linkAnchor.top }, ...(avoid === undefined ? {} : { avoid }) });
  const whyInsets: CanvasInsets = { top: visibleInsets.top, right: 16, bottom: visibleInsets.bottom, left: 16 };

  return (
    <>
      {!viewOnly && !far && selectedNode !== undefined && selected !== null && nodeAnchor !== null && (
        <CanvasNodeTool
          mode="page"
          node={toolNodeOf(selected, selectedNode.xuegen.kind, selectedNode.xuegen.kind === "note" ? selectedNote : null)}
          color={color}
          pinned={false}
          onColor={handleColor}
          onShape={handleShape}
          onRemove={handleRemove}
          onFind={onFindNode === undefined ? undefined : () => onFindNode(selected)}
          related={related}
          onGoRelated={onGoRelated}
          anchor={nodeAnchor}
          boxed
          hidden={nodePending}
        />
      )}
      {!viewOnly && link !== undefined && linkToolAnchor !== null && aiEdge === undefined && (
        <CanvasLinkTool
          key={link.id}
          link={link}
          anchor={linkToolAnchor}
          boxed
          hidden={linkPending}
          onColor={(next) => dispatch({ type: "link-color", id: link.id, color: next })}
          onLabel={(label) => dispatch({ type: "link-label", id: link.id, label })}
          onRemove={() => {
            dispatch({ type: "unlink", id: link.id });
            setSelectedLink(null);
          }}
        />
      )}
      {!viewOnly && aiEdge !== undefined && whyTarget !== null && (
        <CanvasLinkWhy
          key={aiEdge.id}
          edge={aiEdge}
          originNodeId={linkOrigin}
          otherNode={doc.nodes.find((entry) => entry.id === aiLinkOther(aiEdge, linkOrigin))}
          anchor={whyTarget}
          viewport={{ w: viewportWidth, h: viewportHeight }}
          insets={whyInsets}
          onGo={onRevealLinkNode}
          onRemove={onRemoveLink}
        />
      )}
    </>
  );
}
