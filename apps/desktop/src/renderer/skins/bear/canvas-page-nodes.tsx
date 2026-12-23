import type { JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { fileNameOf } from "../../core/canvas/page-model.js";
import { Markdown } from "./content.js";
import { NodeFrame } from "./canvas-nodes.js";

export function ReadOnlyNode({
  node,
  color,
  selected,
}: {
  node: CanvasDocNode;
  color: CanvasColor | null;
  selected: boolean;
}): JSX.Element {
  const kind = node.xuegen.kind;
  let body: JSX.Element;
  if (node.file !== undefined || node.type === "file") {
    body = <span>{fileNameOf(node.file ?? "")}</span>;
  } else if (node.url !== undefined || node.type === "link") {
    body = <span>{node.url ?? ""}</span>;
  } else if (node.text !== undefined && node.text !== "") {
    body = <Markdown markdown={node.text} />;
  } else {
    body = <span>{node.text ?? ""}</span>;
  }
  return (
    <NodeFrame
      id={node.id}
      kind={kind}
      color={color}
      selected={selected}
      head={<span className="bear-node-dot" aria-hidden="true" />}
    >
      <div className="bear-node-readonly">{body}</div>
    </NodeFrame>
  );
}
