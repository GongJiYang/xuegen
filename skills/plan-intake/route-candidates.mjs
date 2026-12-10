import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseToc } from "../reading/book-toc.mjs";
import { estimateLessons } from "./plan-draft.mjs";

function frontmatter(text) {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  return match === null ? "" : match[1];
}

function field(text, key) {
  const fm = frontmatter(text);
  if (fm === "") return "";
  const match = new RegExp(`^${key}:\\s*(.*)$`, "m").exec(fm);
  return match === null ? "" : match[1].trim();
}

function unquote(value) {
  const trimmed = value.trim();
  const quoted =
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")));
  return quoted ? trimmed.slice(1, -1) : trimmed;
}

function compareText(a, b) {
  return a.localeCompare(b, "zh-Hans-CN");
}

async function readDirSafe(dir) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function subjectId(vault, subjectName) {
  const dir = join(vault, "wiki", "subjects");
  for (const entry of await readDirSafe(dir)) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const text = await readFile(join(dir, entry.name), "utf8");
    const heading = text.split("\n").find((line) => /^#\s+/.test(line));
    if (heading === undefined) continue;
    if (heading.replace(/^#\s+/, "").trim() === subjectName) return entry.name.slice(0, -".md".length);
  }
  return null;
}

async function shelfOf(vault, id) {
  const dir = join(vault, "wiki", "shelf");
  const files = new Set();
  const books = [];
  for (const entry of await readDirSafe(dir)) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const text = await readFile(join(dir, entry.name), "utf8");
    const file = unquote(field(text, "file"));
    if (file !== "") files.add(file);
    if (entry.name === "index.md") continue;
    if (unquote(field(text, "kind")) !== "book") continue;
    if (unquote(field(text, "subject")) !== id) continue;
    const toc = parseToc(text);
    books.push({
      title: unquote(field(text, "title")) || entry.name.slice(0, -".md".length),
      shelf: entry.name.slice(0, -".md".length),
      ref: null,
      registered: true,
      hasToc: toc.length > 0,
      lessons: toc.length > 0 ? estimateLessons(toc, null).length : null,
    });
  }
  books.sort((a, b) => compareText(a.title, b.title));
  return { files, books };
}

async function libraryOf(vault, id, registered) {
  const dir = join(vault, "raw", "library", id);
  const names = (await readDirSafe(dir))
    .filter((entry) => entry.isFile() && /\.(pdf|epub)$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort(compareText);
  const items = [];
  for (const name of names) {
    const ref = `raw/library/${id}/${name}`;
    if (registered.has(ref)) continue;
    const base = name.replace(/\.(pdf|epub)$/i, "");
    const at = base.indexOf(" (z-library");
    items.push({
      title: (at === -1 ? base : base.slice(0, at)).trim(),
      shelf: null,
      ref,
      registered: false,
      hasToc: false,
      lessons: null,
    });
  }
  return items;
}

export async function subjectCandidates(vault, subjectName) {
  const id = await subjectId(vault, subjectName);
  if (id === null) {
    return { subject: subjectName, id: null, items: [], reason: "还没有科目页" };
  }
  const { files, books } = await shelfOf(vault, id);
  const items = [...books, ...(await libraryOf(vault, id, files))];
  return {
    subject: subjectName,
    id,
    items,
    reason: items.length === 0 ? "库里和书房都没有这门的资料" : null,
  };
}
