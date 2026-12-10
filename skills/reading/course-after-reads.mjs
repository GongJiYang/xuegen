// 课程页 `## 课后读`（#260：课后读只存课程页）的读取：日历、书房、科目页共用。只读不写。
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { parseAfterReads } from "./shelf-after.mjs";

// 课程页第一个 [[shelf/<书>]]。同 course/close/rules.mjs 的 bookOf，就近复制，
// 免得读书脚本反向依赖收课流程。
function bookOf(text) {
  return /\[\[shelf\/([^\]|]+)/.exec(text)?.[1] ?? null;
}

// 课程页第一个 `# ` 标题；没有（或空）就用 slug。
function titleOf(text, slug) {
  const line = text.split("\n").find((row) => row.startsWith("# "));
  if (line === undefined) return slug;
  return line.slice(2).trim() || slug;
}

// 遍历 wiki/courses/*.md（只看这一层的 .md，跳过 . 开头），每页 `## 课后读` 一行一条：
// [{ course, title, book, entry }]，entry 形状同 parseAfterReads 的元素。
// 按 course 字母序、再按 entry.index。
export async function courseAfterReads(vault) {
  const dir = join(vault, "wiki", "courses");
  if (!existsSync(dir)) return [];
  const names = await readdir(dir);
  const rows = [];
  for (const name of names.filter((n) => n.endsWith(".md") && !n.startsWith(".")).sort()) {
    const course = basename(name, ".md");
    const text = await readFile(join(dir, name), "utf8");
    const title = titleOf(text, course);
    const book = bookOf(text);
    for (const entry of parseAfterReads(text.split("\n"))) {
      rows.push({ course, title, book, entry });
    }
  }
  return rows.sort((a, b) => {
    if (a.course !== b.course) return a.course < b.course ? -1 : 1;
    return a.entry.index - b.entry.index;
  });
}

// 链着这本书的课程页里的课后读行（entry 数组）。
export async function bookAfterReads(vault, book) {
  const rows = await courseAfterReads(vault);
  return rows.filter((row) => row.book === book).map((row) => row.entry);
}
