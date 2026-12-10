import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { parseAfterReads } from "./shelf-after.mjs";

function bookOf(text) {
  return /\[\[shelf\/([^\]|]+)/.exec(text)?.[1] ?? null;
}

function titleOf(text, slug) {
  const line = text.split("\n").find((row) => row.startsWith("# "));
  if (line === undefined) return slug;
  return line.slice(2).trim() || slug;
}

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

export async function bookAfterReads(vault, book) {
  const rows = await courseAfterReads(vault);
  return rows.filter((row) => row.book === book).map((row) => row.entry);
}
