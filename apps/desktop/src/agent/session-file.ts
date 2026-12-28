/**
 * Own-session-file guard.
 *
 * A course remembers its session transcript so 继续学习 can reopen it. The path
 * arrives from settings, so before handing it to Pi it must be proven to be a
 * real transcript inside this home's `sessions/` tree. Resolving both the root
 * and the target with `realpathSync` closes the symlink escape: a link inside
 * `sessions/` that points elsewhere resolves outside the root and is rejected.
 */

import { realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";

/** True for an existing `.jsonl` file physically inside `<home>/sessions`. */
export function isOwnSessionFile(home: string, file: string): boolean {
  if (!file.endsWith(".jsonl")) return false;
  try {
    const root = realpathSync(resolve(home, "sessions"));
    const full = realpathSync(resolve(file));
    if (!full.startsWith(`${root}${sep}`)) return false;
    return statSync(full).isFile();
  } catch {
    // Missing root, missing file, or a broken link: never a valid transcript.
    return false;
  }
}

function canonicalPath(path: string): string {
  const absolute = resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    return canonicalMissing(absolute);
  }
}

function canonicalMissing(absolute: string): string {
  let current = absolute;
  const tail: string[] = [];
  while (true) {
    const parent = dirname(current);
    if (parent === current) return absolute;
    tail.unshift(basename(current));
    current = parent;
    try {
      return join(realpathSync(current), ...tail);
    } catch {
      continue;
    }
  }
}

export function isOwnSessionPath(home: string, file: string): boolean {
  if (!file.endsWith(".jsonl")) return false;
  try {
    const root = canonicalPath(resolve(home, "sessions"));
    const full = canonicalPath(file);
    if (!full.startsWith(`${root}${sep}`)) return false;
    try {
      return statSync(full).isFile();
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === "ENOENT";
    }
  } catch {
    return false;
  }
}
