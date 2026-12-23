import { useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import { MATERIAL_WIDTH } from "@shared/material.js";
import { materialOf } from "../../core/canvas/material-view.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import { stackCapsuleScale, type CanvasStack } from "../../core/canvas/stack.js";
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
  stacks,
  movingIds,
  viewScale,
  onExpandStack,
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
  stacks: readonly CanvasStack[];
  movingIds: ReadonlySet<string>;
  viewScale: number;
  onExpandStack: (stack: CanvasStack) => void;
}): JSX.Element {
  const ids = nodes.map((entry) => entry.id);
  const [domOrder, setDomOrder] = useState<string[]>(() => ids);
  const present = new Set(ids);
  const kept = domOrder.filter((id) => present.has(id));
  const keptSet = new Set(kept);
  const added = ids.filter((id) => !keptSet.has(id));
  const nextOrder = [...kept, ...added];
  if (nextOrder.length !== domOrder.length || nextOrder.some((id, index) => id !== domOrder[index])) {
    setDomOrder(nextOrder);
  }
  const nodeById = new Map(nodes.map((entry) => [entry.id, entry]));
  const orderedNodes = nextOrder.flatMap((id) => {
    const entry = nodeById.get(id);
    return entry === undefined ? [] : [entry];
  });
  const zIndexById = new Map(nodes.map((entry, index) => [entry.id, index + 1]));
  const selectedZ = nodes.length + 1;
  const stackByTop = new Map(stacks.map((stack) => [stack.top, stack]));
  return (
    <>
      {orderedNodes.map((entry) => {
        const point = positions.get(entry.id);
        if (point === undefined) return null;
        const size = sizes.get(entry.id);
        const stack = stackByTop.get(entry.id);
        const below = stack === undefined ? 0 : stack.members.length - 1;
        return (
          <NodeSlot
            key={entry.id}
            id={entry.id}
            left={point.x}
            top={point.y}
            width={entry.doc.width}
            hidden={size === undefined}
            selected={selected === entry.id}
            moving={movingIds.has(entry.id)}
            zIndex={selected === entry.id ? selectedZ : (zIndexById.get(entry.id) ?? 1)}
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
            {stack !== undefined && below > 0 && (
              <button
                type="button"
                className="bear-chip bear-chip--quiet bear-canvas-stack-cap"
                aria-label={canvasStrings.stackCap(below)}
                style={{ transform: `scale(${stackCapsuleScale(viewScale)})` }}
                onClick={(event) => {
                  event.stopPropagation();
                  onExpandStack(stack);
                }}
              >
                {`+${below}`}
              </button>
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
