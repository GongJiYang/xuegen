import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";

export interface CanvasGradeDeps {
  readDoc(canvasId: string): CanvasDoc;
  patchDoc(canvasId: string, patch: CanvasPatch, now: string): void;
  readSection(
    material: MaterialXuegen,
    section: MaterialSection,
    range?: { from?: number; to?: number },
  ): Promise<string>;
  complete(systemPrompt: string, user: string): Promise<string>;
  now(): string;
}
