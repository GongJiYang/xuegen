import type { CanvasDoc, CanvasDocNode, CanvasNodePatch, CanvasPatch } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";

export function colorNodesPatch(
  doc: CanvasDoc,
  ids: readonly string[],
  color: CanvasColor | null,
): CanvasPatch {
  const nodeById = new Map<string, CanvasDocNode>();
  for (const node of doc.nodes) {
    if (!nodeById.has(node.id)) nodeById.set(node.id, node);
  }
  const seen = new Set<string>();
  const setNodes: CanvasNodePatch[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodeById.get(id);
    if (node === undefined) continue;
    if ((node.color ?? null) === color) continue;
    setNodes.push({ id, color });
  }
  return setNodes.length === 0 ? {} : { setNodes };
}
