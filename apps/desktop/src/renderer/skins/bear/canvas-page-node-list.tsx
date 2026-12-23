import { useState, type JSX, type MouseEvent as ReactMouseEvent } from "react";
import type { MaterialSplitOutcome } from "./material-node.js";
import { MATERIAL_WIDTH } from "@shared/material.js";
import type { CanvasPageNode } from "../../core/canvas/page-model.js";
import type { CanvasStack } from "../../core/canvas/stack.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import type { MaterialPlaceholder } from "./canvas-material-add.js";
import { MaterialPlaceholderCard } from "./canvas-material-parts.js";
import { CanvasPageCard } from "./canvas-page-card.js";

interface ZState {
  map: Map<string, number>;
  order: string[];
  max: number;
}

function advanceZ(prev: ZState, orderedIds: readonly string[]): ZState {
  const present = new Set(orderedIds);
  const sameOrder =
    prev.order.length === orderedIds.length && orderedIds.every((id, index) => prev.order[index] === id);
  let map = prev.map;
  let max = prev.max;
  let changed = !sameOrder;
  const copyMap = (): void => {
    if (map === prev.map) map = new Map(prev.map);
  };
  for (const id of prev.map.keys()) {
    if (present.has(id)) continue;
    copyMap();
    map.delete(id);
    changed = true;
  }
  const prevIndex = new Map(prev.order.map((id, index) => [id, index]));
  for (const id of orderedIds) {
    if (!map.has(id)) {
      copyMap();
      max += 1;
      map.set(id, max);
      changed = true;
    }
  }
  orderedIds.forEach((id, index) => {
    const previous = prevIndex.get(id);
    if (previous === undefined || index <= previous) return;
    copyMap();
    max += 1;
    map.set(id, max);
    changed = true;
  });
  if (!changed) return prev;
  return { map, order: [...orderedIds], max };
}

export function CanvasPageNodeList({
  nodes,
  sizes,
  selected,
  measure,
  onSlotClick,
  onEditNote,
  onRemoveNode,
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
  sizes: ReadonlyMap<string, CanvasSize>;
  selected: string | null;
  measure: (id: string, element: HTMLElement) => void;
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onEditNote: (id: string, text: string) => void;
  onRemoveNode: (id: string) => void;
  openMaterial: (file: string) => void;
  splitMaterial: (nodeId: string) => Promise<MaterialSplitOutcome>;
  placeholders: readonly MaterialPlaceholder[];
  dismissPlaceholder: (key: string) => void;
  stacks: readonly CanvasStack[];
  movingIds: ReadonlySet<string>;
  viewScale: number;
  onExpandStack: (topId: string) => void;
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
  const [storedZ, setStoredZ] = useState<ZState>(() => ({ map: new Map(), order: [], max: 0 }));
  const orderedIds = orderedNodes.map((entry) => entry.id);
  const zState = advanceZ(storedZ, orderedIds);
  if (zState !== storedZ) setStoredZ(zState);
  const selectedZ = zState.max + 1;
  const stackByTop = new Map(stacks.map((stack) => [stack.top, stack]));
  return (
    <>
      {orderedNodes.map((entry) => {
        const stack = stackByTop.get(entry.id);
        const below = stack === undefined ? 0 : stack.members.length - 1;
        return (
          <CanvasPageCard
            key={entry.id}
            node={entry.doc}
            selected={selected === entry.id}
            color={entry.color}
            zIndex={selected === entry.id ? selectedZ : (zState.map.get(entry.id) ?? 1)}
            moving={movingIds.has(entry.id)}
            hidden={!sizes.has(entry.id)}
            stackBelow={below}
            viewScale={viewScale}
            onMeasure={measure}
            onClick={onSlotClick}
            onEditNote={onEditNote}
            onRemove={onRemoveNode}
            onOpenMaterial={openMaterial}
            onSplitMaterial={splitMaterial}
            onExpandStack={onExpandStack}
          />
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
