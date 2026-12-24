import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import { sessionComplete } from "../exercise-complete.js";
import { readLearningSettings } from "../session.js";
import type { RunExecFile } from "../tools/run-script.js";
import { readSectionText } from "../canvas/read-section.js";
import type { CanvasTeachDeps } from "./run.js";

export interface CanvasTeachIoOptions {
  exec?: RunExecFile;
  complete?: (systemPrompt: string, user: string) => Promise<string>;
}

export function canvasTeachDeps(
  session: AgentSession,
  vault: string,
  home: string,
  options: CanvasTeachIoOptions = {},
): CanvasTeachDeps {
  const exec = options.exec ?? execFile;
  const complete = options.complete ?? sessionComplete(session);
  return {
    readDoc: (canvasId) => hydrateConcepts(vault, readCanvas(vault, canvasId)),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(vault, canvasId, patch, now);
    },
    readSection: (material, section, range) =>
      readSectionText(vault, material, section, range, exec),
    complete,
    settings: () => readLearningSettings(home),
    now: () => new Date().toISOString(),
    newId: (prefix) => `${prefix}${randomUUID().replaceAll("-", "").slice(0, 8)}`,
  };
}
