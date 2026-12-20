import { useEffect, useState, type JSX, type RefObject } from "react";
import type { CanvasColor, CanvasPoint, CanvasState, NoteShape } from "@shared/lesson-canvas.js";
import type { ArticleState } from "../../core/lesson-article/use-article.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { makeCanvasNote } from "../../core/lesson-canvas/new-note.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import { useCanvasDoubleClick } from "./canvas-double-click.js";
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

export interface CanvasToolsLayerProps {
  article: ArticleState;
  selected: string | null;
  setSelected: (id: string | null) => void;
  setFocusTextarea: (id: string | null) => void;
  nodesById: ReadonlyMap<string, CanvasNodeView>;
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  state: CanvasState;
  dispatch: (action: CanvasAction) => void;
  live: LiveView;
  viewportRef: RefObject<HTMLDivElement | null>;
}

export function CanvasToolsLayer({
  article,
  selected,
  setSelected,
  setFocusTextarea,
  nodesById,
  positions,
  sizes,
  state,
  dispatch,
  live,
  viewportRef,
}: CanvasToolsLayerProps): JSX.Element {
  useCanvasDoubleClick({
    viewportRef,
    getView: live.get,
    notes: state.notes,
    dispatch,
    setSelected,
    setFocusTextarea,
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
    if (element === null || activeNode === undefined) return;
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
  }, [viewportRef, activeNode, dispatch, setSelected]);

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
    setSelected(note.id);
    setFocusTextarea(note.id);
  };

  const handleUnpin = (): void => {
    if (selected === null) return;
    dispatch({ type: "unpin", id: selected });
  };

  return (
    <>
      {activeNode !== undefined && anchor !== null && (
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
      <CanvasSelectionTool
        article={article}
        notes={state.notes}
        viewportRef={viewportRef}
        dispatch={dispatch}
        setSelected={setSelected}
        setFocusTextarea={setFocusTextarea}
      />
    </>
  );
}
