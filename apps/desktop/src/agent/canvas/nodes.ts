import type { CanvasDoc, CanvasDocNode, CanvasPatch } from "../../shared/canvas-doc.js";
import type { PlacementRect } from "../../shared/canvas-placement.js";
import type { MaterialXuegen } from "../../shared/material.js";
export { answerMaterialOf, answerRectsFor } from "../../shared/canvas-ask.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function findMaterialNode(doc: CanvasDoc, materialId: string): CanvasDocNode | null {
  const node = doc.nodes.find((item) => item.id === materialId);
  if (node === undefined || node.xuegen.kind !== "material") return null;
  return node;
}

export function materialOf(node: CanvasDocNode): MaterialXuegen | null {
  const xuegen = node.xuegen;
  if (typeof xuegen.title !== "string" || typeof xuegen.file !== "string") return null;
  if (xuegen.format !== "pdf" && xuegen.format !== "epub" && xuegen.format !== "md") return null;
  if (!Array.isArray(xuegen.sections)) return null;
  return xuegen as unknown as MaterialXuegen;
}

export function rectOf(node: CanvasDocNode): PlacementRect {
  return { x: node.x, y: node.y, w: node.width, h: node.height };
}

export interface IdDeps {
  newId(prefix: string): string;
}

export function uniqueId(deps: IdDeps, doc: CanvasDoc, prefix: string): string {
  const used = new Set<string>();
  for (const node of doc.nodes) used.add(node.id);
  for (const edge of doc.edges) used.add(edge.id);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const id = deps.newId(prefix);
    if (!used.has(id)) return id;
  }
  return `${prefix}${doc.nodes.length + doc.edges.length + 1}`;
}

export function patchWithMoves(
  patch: CanvasPatch,
  moves: ReadonlyArray<{ id: string; x?: number; y?: number }>,
): CanvasPatch {
  if (moves.length === 0) return patch;
  return {
    ...patch,
    setNodes: [
      ...(patch.setNodes ?? []),
      ...moves.map((move) => ({
        id: move.id,
        ...(move.x === undefined ? {} : { x: move.x }),
        ...(move.y === undefined ? {} : { y: move.y }),
      })),
    ],
  };
}
