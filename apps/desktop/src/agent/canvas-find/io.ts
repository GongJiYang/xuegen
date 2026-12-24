import { readCanvas } from "../canvas-store.js";
import { hydrateConcepts } from "../canvas/hydrate.js";
import type { CanvasFindDeps } from "./deps.js";
import { pickProvider } from "./provider.js";

export function canvasFindDeps(
  vault: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): CanvasFindDeps {
  const raw = env.XUEGEN_KEY_EXA_API_KEY;
  const exaKey = typeof raw === "string" ? raw.trim() : "";
  return {
    readDoc: (canvasId) => hydrateConcepts(vault, readCanvas(vault, canvasId)),
    provider: pickProvider(env),
    hasExaKey: exaKey !== "",
    ...(exaKey === "" ? {} : { exaKey }),
  };
}
