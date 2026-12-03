/**
 * Reading sources: the候选原文 under `raw/` and `clippings/` that the
 * new-course form offers when picking教材.
 *
 * The main process owns the filesystem, so this listing happens here rather than
 * in a skill script: it is a cheap directory walk with no state of its own.
 */

import { readdirSync, statSync } from "node:fs";
import { existsSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import type { ReadingSource } from "../../shared/data-protocol.js";

/**
 * The directories a candidate原文 may live in.
 * `clippings/` holds web clippings.
 */
const SOURCE_ROOTS = ["raw", "clippings"] as const;

/** Extensions accepted as候选原文. */
const SOURCE_EXTENSIONS = [".md", ".pdf"] as const;

/** At most this many candidates are returned, newest first. */
const MAX_SOURCES = 50;

/** Normalize a path to forward slashes so comparisons match the link format. */
function toPosix(path: string): string {
  return path.split(sep).join("/");
}

/** True for a path ending in an accepted原文 extension. */
function isSourceFile(name: string): boolean {
  const lower = name.toLowerCase();
  return SOURCE_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/** Walk `dir` recursively, returning absolute file paths. */
function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && isSourceFile(entry.name)) out.push(full);
  }
  return out;
}

/**
 * List candidate原文 files under `raw/` and `clippings/`.
 *
 * Newest modification time first, capped at {@link MAX_SOURCES}.
 */
export function listReadingSources(vault: string): ReadingSource[] {
  const found: ReadingSource[] = [];
  if (!existsSync(vault)) return found;
  // Match by lowercase: on a case-insensitive volume the directory may be
  // spelled differently on disk.
  const wanted = new Set(SOURCE_ROOTS.map((root) => root.toLowerCase()));
  const roots = readdirSync(vault).filter((name) => wanted.has(name.toLowerCase()));
  for (const root of roots) {
    for (const file of walk(join(vault, root))) {
      const path = toPosix(relative(vault, file));
      let modifiedAt = 0;
      try {
        modifiedAt = statSync(file).mtimeMs;
      } catch {
        continue;
      }
      found.push({ path, name: basename(file).replace(/\.[^./]+$/, ""), modifiedAt });
    }
  }
  return found.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, MAX_SOURCES);
}
