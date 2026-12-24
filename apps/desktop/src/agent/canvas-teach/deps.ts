import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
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

export { findMaterialNode, isRecord, materialOf, rectOf, uniqueId } from "../canvas/nodes.js";
