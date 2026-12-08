#!/usr/bin/env node
// 仓库里不许残留合并冲突标记（skin.css 漏过一次）。
// node:test + node:assert，无第三方依赖。
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = dirname(HERE);

const BINARY_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "pdf",
  "epub", "zip", "woff", "woff2", "ttf", "otf", "icns",
]);
const SKIP_FILES = new Set(["package-lock.json"]);

// 行首的冲突标记：<<<<<<< 或 >>>>>>> 后跟一个空格；或整行恰好 7 个等号。
export function findMarkers(text) {
  const hits = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].endsWith("\r") ? lines[i].slice(0, -1) : lines[i];
    if (
      line.startsWith("<<<<<<< ") ||
      line.startsWith(">>>>>>> ") ||
      line === "======="
    ) {
      hits.push(i + 1);
    }
  }
  return hits;
}

function isBinaryOrSkipped(file) {
  const name = file.split("/").pop();
  if (SKIP_FILES.has(name)) return true;
  const dot = name.lastIndexOf(".");
  if (dot === -1) return false;
  return BINARY_EXT.has(name.slice(dot + 1).toLowerCase());
}

test("findMarkers：三种标记各命中一行", () => {
  const text = ["a", "<<<<<<< HEAD", "b", "=======", "c", ">>>>>>> other", "d"].join("\n");
  assert.deepEqual(findMarkers(text), [2, 4, 6]);
});

test("findMarkers：8 个等号、带标题的等号、行中的箭头都不命中", () => {
  assert.deepEqual(findMarkers("========"), []);
  assert.deepEqual(findMarkers("== 标题"), []);
  assert.deepEqual(findMarkers("这里 <<<<<<< 出现在行中间"), []);
  assert.deepEqual(findMarkers("这里 >>>> >>> 也不算"), []);
});

test("findMarkers：干净文字不命中", () => {
  assert.deepEqual(findMarkers(""), []);
  assert.deepEqual(findMarkers("color: red;\nbackground: blue;"), []);
});

test("真实仓库：被跟踪的文本文件里没有冲突标记", async () => {
  const { stdout } = await run("git", ["ls-files"], { cwd: REPO, encoding: "utf8" });
  const files = stdout.split("\n").filter(Boolean).filter((file) => !isBinaryOrSkipped(file));

  const positions = [];
  for (const file of files) {
    let text;
    try {
      text = await readFile(join(REPO, file), "utf8");
    } catch {
      continue;
    }
    for (const line of findMarkers(text)) {
      positions.push(`${file}:${line}`);
    }
  }

  assert.deepEqual(
    positions,
    [],
    `仓库里残留合并冲突标记：\n${positions.join("\n")}`,
  );
});
