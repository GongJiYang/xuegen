import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { compareText } from "../../shared/text-order.js";
import type { MaterialChoice } from "../../shared/material.js";
import { fileNameTitle } from "./file-title.js";
import { paperPages, shelfPages, subjectTitles, vaultFileExists } from "./wiki.js";

const MAX_RAW_FILES = 200;
const RAW_EXTENSIONS = new Set([".pdf", ".epub", ".md", ".markdown", ".txt"]);

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

function rawFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...rawFiles(full));
    else if (entry.isFile() && RAW_EXTENSIONS.has(extensionOf(entry.name))) out.push(full);
  }
  return out;
}

export function materialChoices(vault: string): MaterialChoice[] {
  const books = shelfPages(vault);
  const papers = paperPages(vault);
  const subjects = subjectTitles(vault);
  const registered = new Set<string>();
  for (const page of books) {
    if (page.file !== "") registered.add(page.file);
  }
  for (const page of papers) {
    if (page.file !== "") registered.add(page.file);
  }
  const bookChoices: MaterialChoice[] = books.map((page) => {
    const hasFile = vaultFileExists(vault, page.file);
    const subject = page.subject === "" ? "" : (subjects[page.subject] ?? page.subject);
    return {
      kind: "book",
      title: page.title,
      subtitle: subject,
      source: { shelf: page.slug },
      ...(hasFile ? {} : { missing: true as const }),
    };
  });
  const paperChoices: MaterialChoice[] = papers
    .filter((page) => page.file !== "")
    .map((page) => {
      const hasFile = vaultFileExists(vault, page.file);
      const parts = [page.authors, page.year].filter((part) => part !== "");
      const base = parts.length > 0 ? parts.join(" · ") : page.file;
      return {
        kind: "paper",
        title: page.title,
        subtitle: hasFile ? base : `${base} · 文件不在`,
        source: { file: page.file },
        ...(hasFile ? {} : { missing: true as const }),
      };
    });
  const raw = rawFiles(join(vault, "raw"))
    .map((file) => {
      const rel = toPosix(relative(vault, file));
      let modified = 0;
      try {
        modified = statSync(file).mtimeMs;
      } catch {
        modified = 0;
      }
      return { file, rel, modified };
    })
    .filter((item) => !registered.has(item.rel))
    .sort((a, b) => {
      if (a.modified !== b.modified) return b.modified - a.modified;
      return compareText(a.rel, b.rel);
    })
    .slice(0, MAX_RAW_FILES)
    .map((item) => ({
      kind: "file" as const,
      title: fileNameTitle(item.file),
      subtitle: item.rel,
      source: { file: item.rel },
    }));
  bookChoices.sort((a, b) => compareText(a.title, b.title));
  paperChoices.sort((a, b) => compareText(a.title, b.title));
  return [...bookChoices, ...paperChoices, ...raw];
}
