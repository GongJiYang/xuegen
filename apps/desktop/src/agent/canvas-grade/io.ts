import { execFile } from "node:child_process";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { sessionComplete } from "../exercise-complete.js";
import type { RunExecFile } from "../tools/run-script.js";
import { readSectionText } from "../canvas/read-section.js";
import type { CanvasGradeDeps } from "./deps.js";

export interface CanvasGradeIoOptions {
  exec?: RunExecFile;
  complete?: (systemPrompt: string, user: string) => Promise<string>;
}

export function canvasGradeDeps(
  session: AgentSession,
  vault: string,
  options: CanvasGradeIoOptions = {},
): CanvasGradeDeps {
  const exec = options.exec ?? execFile;
  const complete = options.complete ?? sessionComplete(session);
  return {
    readDoc: (canvasId) => readCanvas(vault, canvasId),
    patchDoc: (canvasId, patch, now) => {
      patchCanvas(vault, canvasId, patch, now);
    },
    readSection: (material, section, range) =>
      readSectionText(vault, material, section, range, exec),
    complete,
    now: () => new Date().toISOString(),
  };
}
