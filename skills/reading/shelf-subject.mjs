// 排进书房后同步科目页：wiki/subjects/<科目>.md 里这本资料那行从「◌ 未制定计划」
// 改成「○ 已排期」（库记号 ◌ → ○ → ● → ✓），行尾补书房链接 [[shelf/<slug>|<short>]]。
// 只动 ◌ 开头且链着同一来源的第一行；其他记号、其他行原样。bookshelf.mjs 的
// draft accept 调用；无第三方依赖。
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const UNSCHEDULED_PREFIX = "- ◌ 未制定计划";
const SCHEDULED_PREFIX = "- ○ 已排期";
// source 原文里的链接目标：`[[<目标>|别名]]` 或 `[[<目标>]]` 都取 <目标>。
const LINK_TARGET_RE = /\[\[([^\]|]+)/;

// 与 bookshelf.mjs 相同的原子写入：shelf-subject 被 bookshelf import，不能反向引用。
async function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}

/**
 * 排进书房后，把科目页里这本资料那行从「◌ 未制定计划」改成「○ 已排期」，行尾加书房链接。
 * @param {string} vault 库根
 * @param {string} source 书页 frontmatter 的 source 字段原文，如 "[[knowledge/sources/2026-11-05-cool-brisk-walk|A Cool Brisk Walk …]]"
 * @param {string} slug 书页 slug
 * @param {string} short 书的短名
 * @returns {Promise<string|null>} 改了的科目页相对路径（如 "wiki/subjects/discrete-math.md"），没找到或不用改就 null
 */
export async function markSubjectScheduled(vault, source, slug, short) {
  const match = LINK_TARGET_RE.exec(String(source ?? ""));
  if (!match) return null;
  const needles = [`[[${match[1]}|`, `[[${match[1]}]]`];
  const dir = join(vault, "wiki", "subjects");
  if (!existsSync(dir)) return null;
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".md")).sort()) {
    const file = join(dir, name);
    const lines = (await readFile(file, "utf8")).split("\n");
    const at = lines.findIndex(
      (line) => line.startsWith(UNSCHEDULED_PREFIX) && needles.some((n) => line.includes(n)),
    );
    if (at === -1) continue;
    lines[at] = lines[at].replace(UNSCHEDULED_PREFIX, SCHEDULED_PREFIX);
    if (!lines[at].includes("[[shelf/")) lines[at] += ` → [[shelf/${slug}|${short}]]`;
    await writeAtomic(file, lines.join("\n"));
    return `wiki/subjects/${name}`;
  }
  return null;
}
