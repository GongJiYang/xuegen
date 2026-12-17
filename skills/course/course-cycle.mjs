#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseCycleWindow } from "../cycle-plan/cycle-window.mjs";

const CYCLE_LINK = /\[\[cycles\/([A-Za-z0-9_-]+)/;

export function cycleIdOf(text) {
  const lines = String(text ?? "").split("\n");
  const start = lines.findIndex((line) => /^##\s+Relationships\s*$/.test(line.trim()));
  if (start !== -1) {
    for (let i = start + 1; i < lines.length; i += 1) {
      if (/^##\s/.test(lines[i])) break;
      const match = CYCLE_LINK.exec(lines[i]);
      if (match) return match[1];
    }
  }
  const match = CYCLE_LINK.exec(String(text ?? ""));
  return match ? match[1] : null;
}

export function vaultRootOfCourse(file) {
  if (!file) return null;
  const courses = dirname(resolve(file));
  const wiki = dirname(courses);
  if (basename(courses) !== "courses" || basename(wiki) !== "wiki") return null;
  return dirname(wiki);
}

export function cycleWindowOf(vault, id) {
  if (!vault || !id) return null;
  const path = join(vault, "wiki", "cycles", `${id}.md`);
  if (!existsSync(path)) return null;
  try {
    return parseCycleWindow(readFileSync(path, "utf8"), `cycles/${id}`);
  } catch {
    return null;
  }
}

export function cycleStartOf(file, text, today) {
  if (!today) return null;
  const window = cycleWindowOf(vaultRootOfCourse(file), cycleIdOf(text));
  if (window === null || today < window.start || today > window.end) return null;
  return window.start;
}
