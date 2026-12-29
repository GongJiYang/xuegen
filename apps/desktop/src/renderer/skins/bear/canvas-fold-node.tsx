import { memo, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import type { FoldCardInfo } from "../../core/canvas/fold-view.js";
import { NodeFrame } from "./canvas-node-frame.js";
import { InlineText } from "./inline-text.js";

export interface CanvasFoldNodeProps {
  node: CanvasDocNode;
  info: FoldCardInfo;
  selected: boolean;
  color: CanvasColor | null;
  far?: boolean | undefined;
  viewOnly?: boolean | undefined;
  onToggle?: ((open: boolean) => void) | undefined;
}

function CanvasFoldNodeView({
  node,
  info,
  selected,
  color,
  viewOnly = false,
  onToggle,
}: CanvasFoldNodeProps): JSX.Element {
  return (
    <NodeFrame
      id={node.id}
      kind="fold"
      color={color}
      tone={info.tone}
      selected={selected}
      open={info.open}
      head={<span className="bear-fold-head">{info.head}</span>}
    >
      <div className="bear-fold-node">
        <h3 className="bear-node-title bear-fold-title">
          <InlineText text={info.title} />
        </h3>
        {!viewOnly && (
          <div className="bear-fold-foot">
            <button
              type="button"
              className="bear-link"
              aria-expanded={info.open}
              onClick={(event) => {
                event.stopPropagation();
                onToggle?.(!info.open);
              }}
            >
              {info.open ? canvasStrings.foldCollapse : canvasStrings.foldExpand(info.cards)}
            </button>
          </div>
        )}
      </div>
    </NodeFrame>
  );
}

export function foldNodePropsEqual(left: CanvasFoldNodeProps, right: CanvasFoldNodeProps): boolean {
  return (
    left.node === right.node &&
    left.info === right.info &&
    left.selected === right.selected &&
    left.color === right.color &&
    left.far === right.far &&
    left.viewOnly === right.viewOnly &&
    left.onToggle === right.onToggle
  );
}

export const CanvasFoldNode = memo(CanvasFoldNodeView, foldNodePropsEqual);
