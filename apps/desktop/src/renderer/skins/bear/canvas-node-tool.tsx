import { useLayoutEffect, useRef, useState, type CSSProperties, type JSX } from "react";
import { CANVAS_COLORS, type CanvasColor, type CanvasNote, type NoteShape } from "@shared/lesson-canvas.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { findStrings } from "../../core/canvas/find-strings.js";
import type { RelatedConcept } from "../../core/canvas/concept-view.js";
import { dropBelowTopRow, type PlaceRect } from "../../core/canvas/node-tool-place.js";
import { CanvasRelatedMenu } from "./canvas-related-menu.js";

export interface CanvasNodeToolAnchor {
  left: number;
  top: number;
}

export type CanvasNodeToolNode = CanvasNodeView | { id: string; kind: string; note?: CanvasNote | null };

export function CanvasNodeTool({
  node,
  color,
  pinned,
  mode = "lesson",
  onColor,
  onShape,
  onRemove,
  onAddChild,
  onUnpin,
  onFind,
  related,
  onGoRelated,
  anchor,
  boxed = false,
  hidden = false,
}: {
  node: CanvasNodeToolNode;
  color: CanvasColor | null;
  pinned: boolean;
  mode?: "lesson" | "page";
  onColor: (color: CanvasColor | null) => void;
  onShape?: (shape: NoteShape) => void;
  onRemove?: () => void;
  onAddChild?: () => void;
  onUnpin?: () => void;
  onFind?: (() => void) | undefined;
  related?: readonly RelatedConcept[] | undefined;
  onGoRelated?: ((nodeId: string) => void) | undefined;
  anchor: CanvasNodeToolAnchor;
  boxed?: boolean | undefined;
  hidden?: boolean | undefined;
}): JSX.Element | null {
  const toolRef = useRef<HTMLDivElement | null>(null);
  const [dropTop, setDropTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = toolRef.current;
    if (element === null || boxed || hidden || mode === "page" || node.kind === "root") {
      setDropTop((previous) => (previous === null ? previous : null));
      return;
    }
    const canvas = element.closest<HTMLElement>(".bear-canvas");
    if (canvas === null) return;
    const rect = element.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : element.offsetWidth;
    const height = rect.height > 0 ? rect.height : element.offsetHeight;
    if (width <= 0 || height <= 0) return;
    const canvasRect = canvas.getBoundingClientRect();
    const topRow: PlaceRect[] = [];
    for (const found of canvas.querySelectorAll<HTMLElement>(".bear-canvas-tools, .bear-canvas-ol-btn")) {
      const box = found.getBoundingClientRect();
      if (box.width <= 0 && box.height <= 0) continue;
      const left = box.left - canvasRect.left;
      const top = box.top - canvasRect.top;
      topRow.push({ left, top, right: left + box.width, bottom: top + box.height });
    }
    const next = dropBelowTopRow({ anchor, tool: { w: width, h: height }, topRow });
    setDropTop((previous) => (previous === next ? previous : next));
  }, [anchor, boxed, hidden, mode, node.kind]);
  if (node.kind === "root") return null;
  const page = mode === "page";
  const groups: JSX.Element[][] = [];
  const swatches: JSX.Element[] = CANVAS_COLORS.map((entry) => (
    <button
      key={`color:${entry}`}
      type="button"
      className="bear-canvas-sw"
      style={{ "--c": `var(--canvas-${entry})` } as CSSProperties}
      aria-label={canvasStrings.colorNames[entry]}
      aria-pressed={color === entry}
      onClick={() => onColor(entry)}
    />
  ));
  swatches.push(
    <button
      key="color:none"
      type="button"
      className="bear-canvas-sw"
      style={{ "--c": "transparent" } as CSSProperties}
      aria-label={canvasStrings.noColor}
      aria-pressed={color === null}
      onClick={() => onColor(null)}
    />,
  );
  groups.push(swatches);
  const note =
    node.kind === "note" && "note" in node && node.note !== null && typeof node.note === "object" && "shape" in node.note
      ? (node.note as CanvasNote)
      : null;
  if (note !== null) {
    const shape = note.shape;
    const shapes: { value: NoteShape; label: string }[] = [
      { value: "box", label: canvasStrings.shapeBox },
      { value: "pill", label: canvasStrings.shapePill },
      { value: "sticky", label: canvasStrings.shapeSticky },
    ];
    groups.push(
      shapes.map((entry) => (
        <button
          key={`shape:${entry.value}`}
          type="button"
          className="bear-float-btn"
          aria-pressed={shape === entry.value}
          onClick={() => onShape?.(entry.value)}
        >
          {entry.label}
        </button>
      )),
    );
  }
  if (!page && node.kind === "card" && onAddChild !== undefined) {
    groups.push([
      <button key="add-child" type="button" className="bear-float-btn" onClick={onAddChild}>
        {canvasStrings.addChild}
      </button>,
    ]);
  }
  if (!page && pinned && onUnpin !== undefined) {
    groups.push([
      <button key="unpin" type="button" className="bear-float-btn" onClick={onUnpin}>
        {canvasStrings.unpin}
      </button>,
    ]);
  }
  if ((page || node.kind !== "card") && onRemove !== undefined) {
    const actions: JSX.Element[] = [];
    const findable =
      node.kind === "card" ||
      node.kind === "answer" ||
      node.kind === "concept" ||
      node.kind === "note" ||
      node.kind === "material";
    if (page && related !== undefined && related.length > 0 && onGoRelated !== undefined) {
      actions.push(<CanvasRelatedMenu key="related" items={related} onGo={onGoRelated} />);
    }
    if (page && onFind !== undefined && findable) {
      actions.push(
        <button key="find" type="button" className="bear-float-btn" onClick={onFind}>
          {findStrings.action}
        </button>,
      );
    }
    actions.push(
      <button key="remove" type="button" className="bear-float-btn" onClick={onRemove}>
        {canvasStrings.remove}
      </button>,
    );
    groups.push(actions);
  }
  const content: JSX.Element[] = [];
  groups.forEach((group, index) => {
    if (index > 0) content.push(<span key={`sep:${index}`} className="bear-float-sep" />);
    content.push(...group);
  });
  return (
    <div
      ref={toolRef}
      className="bear-float bear-canvas-float bear-canvas-node-tool"
      style={{
        left: anchor.left,
        top: dropTop === null ? anchor.top : dropTop,
        ...(dropTop !== null
          ? { transform: "translateX(-50%)" }
          : boxed
            ? { transform: "none" }
            : {}),
        ...(hidden ? { visibility: "hidden", pointerEvents: "none" } : {}),
      }}
    >
      {content}
    </div>
  );
}
