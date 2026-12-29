import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import type { LearningSettings } from "../../shared/learning-flow/settings.js";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import type { ReviewModelInfo } from "../lesson-review-core.js";

export interface CanvasReviewDeps {
  readDoc(canvasId: string): CanvasDoc;
  patchDoc(canvasId: string, patch: CanvasPatch, now: string): void;
  readSection(
    material: MaterialXuegen,
    section: MaterialSection,
    range?: { from?: number; to?: number },
  ): Promise<string>;
  completeReview(systemPrompt: string, user: string): Promise<string>;
  reviewModel: ReviewModelInfo;
  completeTeach(systemPrompt: string, user: string): Promise<string>;
  settings(): LearningSettings;
  now(): string;
}
