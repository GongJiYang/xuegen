import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";

export interface CanvasLinkDeps {
  readDoc(canvasId: string): CanvasDoc;
  patchDoc(canvasId: string, patch: CanvasPatch, now: string): void;
  complete(systemPrompt: string, user: string): Promise<string>;
  settings(): LearningSettings;
  now(): string;
  newId(prefix: string): string;
}
