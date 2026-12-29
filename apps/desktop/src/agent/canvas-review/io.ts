import { execFile } from "node:child_process";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import { readSectionText } from "../canvas/read-section.js";
import { sessionComplete } from "../exercise-complete.js";
import { readLearningSettings } from "../session.js";
import type { RunExecFile } from "../tools/run-script.js";
import type { ReviewModelInfo } from "../lesson-review-core.js";
import type { CanvasReviewDeps } from "./deps.js";

export interface CanvasReviewIoOptions {
  exec?: RunExecFile;
  completeReview?: (systemPrompt: string, user: string) => Promise<string>;
  completeTeach?: (systemPrompt: string, user: string) => Promise<string>;
  reviewModel?: ReviewModelInfo;
}

export function canvasReviewDeps(
  session: AgentSession,
  vault: string,
  home: string,
  options: CanvasReviewIoOptions = {},
): CanvasReviewDeps {
  const exec = options.exec ?? execFile;
  return {
    readDoc: (canvasId) => hydrateConcepts(vault, readCanvas(vault, canvasId)),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(vault, canvasId, patch, now);
    },
    readSection: (material, section, range) =>
      readSectionText(vault, material, section, range, exec),
    completeReview: options.completeReview ?? sessionComplete(session),
    reviewModel: options.reviewModel ?? { id: session.model?.id ?? "", same: false },
    completeTeach: options.completeTeach ?? sessionComplete(session),
    settings: () => readLearningSettings(home),
    now: () => new Date().toISOString(),
  };
}
