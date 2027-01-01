import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { addMaterial } from "../material/add.js";
import { readShelfPage } from "../material/wiki.js";
import {
  createCanvas,
  listCanvases,
  patchCanvas,
  readCanvas,
} from "../canvas-store.js";
import { canvasTarget } from "../canvas-fs.js";
import type { CourseCanvasDeps } from "./run.js";

function pruneBackups(dir: string, id: string): void {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}-\\d{4}-\\d{2}-\\d{2}T.*\\.canvas$`);
  const names = readdirSync(dir).filter((name) => pattern.test(name));
  if (names.length <= 5) return;
  const entries = names.map((name) => {
    let mtime = 0;
    try {
      mtime = statSync(join(dir, name)).mtimeMs;
    } catch {
      mtime = 0;
    }
    return { name, mtime };
  });
  entries.sort(
    (left, right) =>
      right.mtime - left.mtime ||
      right.name.length - left.name.length ||
      (left.name < right.name ? 1 : -1),
  );
  for (const entry of entries.slice(5)) {
    try {
      unlinkSync(join(dir, entry.name));
    } catch {
      void 0;
    }
  }
}

export function backupCanvasFile(
  vault: string,
  home: string,
  id: string,
  now: string,
): void {
  const { target } = canvasTarget(vault, id);
  if (!existsSync(target)) return;
  const dir = join(home, "backups", "canvases");
  mkdirSync(dir, { recursive: true });
  const stamp = now.replace(/[:.]/g, "-");
  let name = `${id}-${stamp}.canvas`;
  let dest = join(dir, name);
  for (let count = 2; existsSync(dest); count += 1) {
    name = `${id}-${stamp}-${count}.canvas`;
    dest = join(dir, name);
  }
  copyFileSync(target, dest);
  pruneBackups(dir, id);
}

export function courseCanvasDeps(
  vault: string,
  home: string,
  now: () => string = () => new Date().toISOString(),
): CourseCanvasDeps {
  return {
    now,
    listCanvasIds: () => listCanvases(vault).map((item) => item.id),
    readCanvas: (id) => readCanvas(vault, id),
    createCanvas: (input) => createCanvas(vault, input, home),
    patchCanvas: (id, patch, at) => {
      patchCanvas(vault, id, patch, at);
    },
    addMaterial: (input) =>
      addMaterial(
        vault,
        { kind: "canvas.addMaterial", id: input.id, source: input.source, x: input.x, y: input.y },
        { now: now(), ...(input.quiet === true ? { quiet: true } : {}) },
      ),
    backupCanvas: (id) => backupCanvasFile(vault, home, id, now()),
    removeCanvas: (id) => {
      const { target } = canvasTarget(vault, id);
      if (existsSync(target)) unlinkSync(target);
    },
    readConceptPage: (path) => readFileSync(join(vault, path), "utf8"),
    findShelfFile: (shelf) => {
      const page = readShelfPage(vault, shelf);
      return page === null || page.file === "" ? null : page.file;
    },
    readShelfPageOffset: (shelf) => readShelfPage(vault, shelf)?.pageOffset,
    newId: (prefix) => `${prefix}${randomUUID().replaceAll("-", "").slice(0, 8)}`,
  };
}
