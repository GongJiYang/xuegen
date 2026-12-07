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

/** 书页 source 原文里的链接目标（同 markSubjectScheduled 的取法）；取不到给 null。 */
export function sourceTarget(source) {
  const match = LINK_TARGET_RE.exec(String(source ?? ""));
  return match ? match[1] : null;
}

/**
 * 每本书属于哪个科目：扫 wiki/subjects/*.md 里以「- 」开头的行，行里链着的 [[<目标>…
 * 记成 目标 → 科目 slug（文件名去 .md）。同一目标出现在多个科目页时取文件名排序靠前的。
 * 只读，不改任何文件。
 * @param {string} vault 库根
 * @returns {Promise<Map<string, string>>}
 */
export async function subjectsBySource(vault) {
  const bySource = new Map();
  const dir = join(vault, "wiki", "subjects");
  if (!existsSync(dir)) return bySource;
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".md")).sort()) {
    const slug = name.slice(0, -".md".length);
    const text = await readFile(join(dir, name), "utf8");
    for (const line of text.split("\n")) {
      if (!line.startsWith("- ")) continue;
      for (const match of line.matchAll(/\[\[([^\]|]+)/g)) {
        if (!bySource.has(match[1])) bySource.set(match[1], slug);
      }
    }
  }
  return bySource;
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
  const target = sourceTarget(source);
  if (target === null) return null;
  const needles = [`[[${target}|`, `[[${target}]]`];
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
