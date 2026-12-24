import { randomUUID } from "node:crypto";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import { sessionComplete } from "../exercise-complete.js";
import { readLearningSettings } from "../session.js";
import type { CanvasLinkDeps } from "./deps.js";

export interface CanvasLinkIoOptions {
  complete?: (systemPrompt: string, user: string) => Promise<string>;
}

export function canvasLinkDeps(
  session: AgentSession,
  vault: string,
  home: string,
  options: CanvasLinkIoOptions = {},
): CanvasLinkDeps {
  const complete = options.complete ?? sessionComplete(session, { reasoning: "low", maxTokens: 8192 });
  return {
    readDoc: (canvasId) => hydrateConcepts(vault, readCanvas(vault, canvasId)),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(vault, canvasId, patch, now);
    },
    complete,
    settings: () => readLearningSettings(home),
    now: () => new Date().toISOString(),
    newId: (prefix) => `${prefix}${randomUUID().replaceAll("-", "").slice(0, 8)}`,
  };
}
