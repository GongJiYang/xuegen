import { useEffect, useState, type JSX, type RefObject } from "react";
import type { CanvasColor, CanvasLink, CanvasPoint, CanvasState, NoteShape } from "@shared/lesson-canvas.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import { edgeMidpoint } from "../../core/lesson-canvas/edges.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { makeCanvasNote } from "../../core/lesson-canvas/new-note.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { useCanvasDoubleClick } from "./canvas-double-click.js";
import { CanvasLinkTool, type CanvasLinkToolAnchor } from "./canvas-link-tool.js";
import { CanvasNodeTool, type CanvasNodeToolAnchor } from "./canvas-node-tool.js";
import { CanvasSelectionTool } from "./canvas-selection-tool.js";
import { nodeWidth } from "./canvas-view-parts.js";

function toolAnchorOf(
  node: CanvasNodeView,
  point: CanvasPoint,
  size: CanvasSize | undefined,
  viewportWidth: number,
  view: LiveView["committed"],
): CanvasNodeToolAnchor {
  const scale = view.scale;
  const width = (size?.w ?? nodeWidth(node)) * scale;
  const center = point.x * scale + view.x + width / 2;
  const maxLeft = Math.max(160, viewportWidth - 160);
  return {
    left: Math.min(Math.max(center, 160), maxLeft),
    top: Math.max(point.y * scale + view.y, 52),
  };
}

function linkToolAnchor(
  link: CanvasLink,
  positions: ReadonlyMap<string, CanvasPoint>,
  sizes: ReadonlyMap<string, CanvasSize>,
  view: LiveView["committed"],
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

export interface CanvasToolsLayerProps {
  article: ArticleState;
  selected: string | null;
  setSelected: (id: string | null) => void;
  selectedLink: string | null;
  setSelectedLink: (id: string | null) => void;
  onNewNote: (id: string) => void;
  nodesById: ReadonlyMap<string, CanvasNodeView>;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  state: CanvasState;
  dispatch: (action: CanvasAction) => void;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
  viewOnly?: boolean | undefined;
}

export function CanvasToolsLayer({
  article,
  selected,
  setSelected,
  selectedLink,
  setSelectedLink,
  onNewNote,
  nodesById,
  positions,
  sizes,
  state,
  dispatch,
  live,
  viewportRef,
  viewOnly = false,
}: CanvasToolsLayerProps): JSX.Element {
  useCanvasDoubleClick({
    viewportRef,
    getView: live.get,
    notes: state.notes,
    dispatch,
    onNewNote,
    skipBlank: viewOnly,
  });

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

  const selectedNode = selected === null ? undefined : nodesById.get(selected);
  const activeNode = selectedNode !== undefined && selectedNode.kind !== "root" ? selectedNode : undefined;

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || activeNode === undefined || viewOnly) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (activeNode.kind === "card") return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]") !== null) {
        return;
      }
      event.preventDefault();
      dispatch({ type: "remove", id: activeNode.id });
      setSelected(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, activeNode, dispatch, setSelected, viewOnly]);

  useEffect(() => {
    const element = viewportRef.current;
    if (element === null || selectedLink === null || viewOnly) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]") !== null) {
        return;
      }
      event.preventDefault();
      dispatch({ type: "unlink", id: selectedLink });
      setSelectedLink(null);
    };
    element.addEventListener("keydown", onKeyDown);
    return () => element.removeEventListener("keydown", onKeyDown);
  }, [viewportRef, selectedLink, dispatch, setSelectedLink, viewOnly]);

  const point = selected === null ? undefined : positions.get(selected);
  const anchor =
    activeNode === undefined || point === undefined
      ? null
      : toolAnchorOf(activeNode, point, sizes.get(activeNode.id), viewportWidth, live.committed);

  const color: CanvasColor | null = selected === null ? null : state.colors[selected] ?? null;
  const pinned = selected !== null && Object.hasOwn(state.positions, selected);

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
    dispatch({ type: "remove", id: selected });
    setSelected(null);
  };

  const handleAddChild = (): void => {
    if (activeNode === undefined || activeNode.kind !== "card") return;
    const inherited = state.colors[activeNode.id] ?? null;
    const note = makeCanvasNote({
      notes: state.notes,
      parent: activeNode.id,
      paragraph: null,
      quote: null,
      shape: "box",
    });
    dispatch({ type: "add-note", note, at: null });
    if (inherited !== null) dispatch({ type: "color", id: note.id, color: inherited });
    onNewNote(note.id);
  };

  const handleUnpin = (): void => {
    if (selected === null) return;
    dispatch({ type: "unpin", id: selected });
  };

  const selectedLinkEntry = selectedLink === null ? undefined : state.links.find((link) => link.id === selectedLink);
  const linkAnchor =
    selectedLinkEntry === undefined ? null : linkToolAnchor(selectedLinkEntry, positions, sizes, live.committed);

  const handleLinkColor = (color: CanvasColor | null): void => {
    if (selectedLink === null) return;
    dispatch({ type: "link-color", id: selectedLink, color });
  };

  const handleLinkLabel = (label: string): void => {
    if (selectedLink === null) return;
    dispatch({ type: "link-label", id: selectedLink, label });
  };

  const handleLinkRemove = (): void => {
    if (selectedLink === null) return;
    dispatch({ type: "unlink", id: selectedLink });
    setSelectedLink(null);
  };

  return (
    <>
      {!viewOnly && activeNode !== undefined && anchor !== null && (
        <CanvasNodeTool
          node={activeNode}
          color={color}
          pinned={pinned}
          onColor={handleColor}
          onShape={handleShape}
          onRemove={handleRemove}
          onAddChild={handleAddChild}
          onUnpin={handleUnpin}
          anchor={anchor}
        />
      )}
      {!viewOnly && selectedLinkEntry !== undefined && linkAnchor !== null && (
        <CanvasLinkTool
          key={selectedLinkEntry.id}
          link={selectedLinkEntry}
          anchor={linkAnchor}
          onColor={handleLinkColor}
          onLabel={handleLinkLabel}
          onRemove={handleLinkRemove}
        />
      )}
      {!viewOnly && (
        <CanvasSelectionTool
          article={article}
          notes={state.notes}
          viewportRef={viewportRef}
          dispatch={dispatch}
          onNewNote={onNewNote}
        />
      )}
    </>
  );
}
