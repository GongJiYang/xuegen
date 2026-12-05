/**
 * 代理加载哪些技能：仓库 `skills/` 与用户 `<home>/skills/` 下每个含 SKILL.md 的子目录，
 * 去掉 desktop.json `disabledSkills` 里关掉的（用户 12-01 定：关掉的技能不加载，模型不会自动选用）。
 *
 * Read-only on `desktop.json` — the main process is its only writer
 * (`main/settings.ts`). A missing, unreadable, or malformed file means
 * "nothing disabled", matching `readSettings()`'s fallback to defaults.
 */

import { existsSync, readdirSync, readFileSync, type Dirent } from "node:fs";
import { join } from "node:path";
import { compareText } from "../shared/text-order.js";

export function readDisabledSkills(home: string): string[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(home, "desktop.json"), "utf8"));
    if (typeof parsed !== "object" || parsed === null) return [];
    const list = (parsed as Record<string, unknown>).disabledSkills;
    if (!Array.isArray(list)) return [];
    return list.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function enabledSkillDirs(
  root: string,
  disabled: readonly string[],
  keep?: (name: string) => boolean,
): string[] {
  const excluded = new Set(disabled);
  let entries: Dirent[];
  try {
    // A missing root (or a stray file at its path) must not break session start.
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !excluded.has(entry.name) &&
        (keep === undefined || keep(entry.name)) &&
        existsSync(join(root, entry.name, "SKILL.md")),
    )
    .sort((a, b) => compareText(a.name, b.name))
    .map((entry) => join(root, entry.name));
}
