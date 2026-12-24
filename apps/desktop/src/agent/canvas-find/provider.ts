import { existsSync } from "node:fs";
import { join } from "node:path";
import type { FindDirection, FindPrefer } from "../../shared/canvas-find.js";
import { sampleProvider } from "./sample.js";

export { SAMPLE_DELAY_MS } from "./sample.js";

export interface FindInput {
  title: string;
  body: string;
  text: string;
  prefer: FindPrefer;
  exclude: readonly string[];
  onCanvas: { nodeId: string; title: string; url?: string; file?: string }[];
}

export interface FindOutput {
  direction: FindDirection;
  note: string;
  items: unknown;
}

export interface FindProvider {
  find(input: FindInput, signal?: AbortSignal): Promise<FindOutput>;
}

function isPackagedApp(): boolean {
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (typeof resources !== "string" || resources === "") return false;
  return existsSync(join(resources, "xuegen", "package.json"));
}

export function pickProvider(
  env: Readonly<Record<string, string | undefined>>,
): FindProvider | null {
  if (isPackagedApp()) return null;
  const samplePath = env.XUEGEN_FIND_SAMPLE;
  if (typeof samplePath !== "string" || samplePath.trim() === "") return null;
  return sampleProvider(samplePath.trim());
}
