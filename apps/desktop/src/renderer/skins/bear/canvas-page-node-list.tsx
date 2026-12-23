import type { JSX, MouseEvent as ReactMouseEvent } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { MATERIAL_WIDTH } from "@shared/material.js";
import { materialOf } from "../../core/canvas/material-view.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { MaterialPlaceholder } from "./canvas-material-add.js";
import { MaterialPlaceholderCard } from "./canvas-material-parts.js";
import { NoteNode } from "./canvas-nodes.js";
import { ReadOnlyNode } from "./canvas-page-nodes.js";
import { MaterialNode } from "./material-node.js";
import { NodeSlot } from "./canvas-view-parts.js";

export function CanvasPageNodeList({
  nodes,
  positions,
  sizes,
  selected,
  measure,
  onSlotClick,
  dispatch,
  removeNode,
  openMaterial,
  splitMaterial,
  placeholders,
  dismissPlaceholder,
}: {
  nodes: readonly CanvasPageNode[];
  positions: ReadonlyMap<string, CanvasPoint>;
  sizes: ReadonlyMap<string, CanvasSize>;
  selected: string | null;
  measure: (id: string, element: HTMLElement) => void;
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  dispatch: (action: CanvasAction) => void;
  removeNode: (id: string) => void;
  openMaterial: (file: string) => void;
  splitMaterial: (nodeId: string) => Promise<{ ok: boolean; error?: string }>;
  placeholders: readonly MaterialPlaceholder[];
  dismissPlaceholder: (key: string) => void;
}): JSX.Element {
  return (
    <>
      {nodes.map((entry) => {
        const point = positions.get(entry.id);
        if (point === undefined) return null;
        const size = sizes.get(entry.id);
        return (
          <NodeSlot
            key={entry.id}
            id={entry.id}
            left={point.x}
            top={point.y}
            width={entry.doc.width}
            hidden={size === undefined}
            selected={selected === entry.id}
            onMeasure={measure}
            onClick={onSlotClick}
          >
            {entry.note === null ? (
              materialOf(entry.doc) !== null ? (
                <MaterialNode
                  node={entry.doc}
                  selected={selected === entry.id}
                  color={entry.color}
                  onOpen={openMaterial}
                  onSplit={splitMaterial}
                />
              ) : (
                <ReadOnlyNode node={entry.doc} color={entry.color} selected={selected === entry.id} />
              )
            ) : (
              <NoteNode
                note={entry.note}
                selected={selected === entry.id}
                color={entry.color}
                label={canvasStrings.note}
                onText={(text) => dispatch({ type: "edit-note", id: entry.id, text })}
                onRemove={() => removeNode(entry.id)}
              />
            )}
          </NodeSlot>
        );
      })}
      {placeholders.map((placeholder) => (
        <div
          key={placeholder.key}
          className="bear-canvas-slot"
          style={{ left: placeholder.x, top: placeholder.y, width: MATERIAL_WIDTH }}
          data-placeholder-slot={placeholder.key}
        >
          <MaterialPlaceholderCard
            title={placeholder.title}
            status={placeholder.status}
            error={placeholder.error}
            onDismiss={() => dismissPlaceholder(placeholder.key)}
          />
        </div>
      ))}
    </>
  );
}
