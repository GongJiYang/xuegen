import type { CSSProperties, JSX } from "react";
import { CANVAS_COLORS, type CanvasColor, type NoteShape } from "@shared/lesson-canvas.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";

export interface CanvasNodeToolAnchor {
  left: number;
  top: number;
}

export function CanvasNodeTool({
  node,
  color,
  pinned,
  onColor,
  onShape,
  onRemove,
  onAddChild,
  onUnpin,
  anchor,
}: {
  node: CanvasNodeView;
  color: CanvasColor | null;
  pinned: boolean;
  onColor: (color: CanvasColor | null) => void;
  onShape: (shape: NoteShape) => void;
  onRemove: () => void;
  onAddChild: () => void;
  onUnpin: () => void;
  anchor: CanvasNodeToolAnchor;
}): JSX.Element | null {
  if (node.kind === "root") return null;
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
  if (node.kind === "note") {
    const shape = node.note.shape;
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
          onClick={() => onShape(entry.value)}
        >
          {entry.label}
        </button>
      )),
    );
  }
  if (node.kind === "card") {
    groups.push([
      <button key="add-child" type="button" className="bear-float-btn" onClick={onAddChild}>
        {canvasStrings.addChild}
      </button>,
    ]);
  }
  if (pinned) {
    groups.push([
      <button key="unpin" type="button" className="bear-float-btn" onClick={onUnpin}>
        {canvasStrings.unpin}
      </button>,
    ]);
  }
  if (node.kind !== "card") {
    groups.push([
      <button key="remove" type="button" className="bear-float-btn" onClick={onRemove}>
        {canvasStrings.remove}
      </button>,
    ]);
  }
  const content: JSX.Element[] = [];
  groups.forEach((group, index) => {
    if (index > 0) content.push(<span key={`sep:${index}`} className="bear-float-sep" />);
    content.push(...group);
  });
  return (
    <div
      className="bear-float bear-canvas-float bear-canvas-node-tool"
      style={{ left: anchor.left, top: anchor.top }}
    >
      {content}
    </div>
  );
}
