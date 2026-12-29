import { existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export const FINISH_MARKER = ".canvas-finish";

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isMarker(path: string): boolean {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

export function cleanupFinishStaging(
  workspace: string,
  slug: string,
  options: { includeCommitted?: boolean } = {},
): void {
  const closeDir = join(workspace, ".close");
  if (!existsSync(closeDir)) return;
  let names: string[];
  try {
    names = readdirSync(closeDir);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(`${slug}-`)) continue;
    const dir = join(closeDir, name);
    if (!isDirectory(dir)) continue;
    if (!isMarker(join(dir, FINISH_MARKER))) continue;
    if (!options.includeCommitted && existsSync(join(dir, "committed"))) continue;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      void 0;
    }
  }
}
