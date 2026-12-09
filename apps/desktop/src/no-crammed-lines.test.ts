// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = fileURLToPath(new URL("./", import.meta.url));
const CRAMMED = /;\s+(?:import|export|const|let|type|interface|case|return)\s/g;

/** True when `index` falls inside a template literal or double-quoted string. */
function insideString(line: string, index: number): boolean {
  const before = line.slice(0, index);
  const backticks = before.split("`").length - 1;
  const doubles = before.split('"').length - 1;
  return backticks % 2 === 1 || doubles % 2 === 1;
}

/** True when the whole line is a comment (`//`, `/*`, or a `*` continuation). */
function isCommentLine(line: string): boolean {
  const trimmed = line.trimStart();
  return trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*");
}

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "test-fixtures" || entry.name === "node_modules") continue;
      files.push(...sourceFiles(path));
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (/\.test\.tsx?$/.test(entry.name)) continue;
    files.push(path);
  }
  return files;
}

function crammedLines(): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(SOURCE_ROOT)) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (isCommentLine(line)) return;
      for (const match of line.matchAll(CRAMMED)) {
        const at = match.index ?? 0;
        if (insideString(line, at)) continue;
        found.push(`${relative(SOURCE_ROOT, file)}:${index + 1}`);
        break;
      }
    });
  }
  return found;
}

describe("source lines", () => {
  it("does not cram two statements onto one line", () => {
    expect(crammedLines()).toEqual([]);
  });
});
