import type { CanvasDoc, CanvasDocNode, CanvasPatch } from "../../shared/canvas-doc.js";
import type { PlacementRect } from "../../shared/canvas-placement.js";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";

export interface CanvasTeachDeps {
  readDoc(canvasId: string): CanvasDoc;
  patchDoc(canvasId: string, patch: CanvasPatch, now: string): void;
  readSection(
    material: MaterialXuegen,
    section: MaterialSection,
    range?: { from?: number; to?: number },
  ): Promise<string>;
  complete(systemPrompt: string, user: string): Promise<string>;
  settings(): LearningSettings;
  now(): string;
  newId(prefix: string): string;
}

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

export function uniqueId(deps: CanvasTeachDeps, doc: CanvasDoc, prefix: string): string {
  const used = new Set<string>();
  for (const node of doc.nodes) used.add(node.id);
  for (const edge of doc.edges) used.add(edge.id);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const id = deps.newId(prefix);
    if (!used.has(id)) return id;
  }
  return `${prefix}${doc.nodes.length + doc.edges.length + 1}`;
}
