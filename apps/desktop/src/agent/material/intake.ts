import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { copyFile, mkdir, readdir, realpath, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { compareText } from "../../shared/text-order.js";
import type { RunExecFile } from "../tools/run-script.js";
import { fileNameTitle } from "./file-title.js";
import { readPdfInfo } from "./outline.js";
import { matchPaperPage, matchShelfPage } from "./wiki.js";

export interface IntakeOptions {
  exec?: RunExecFile;
  copy?: (source: string, dest: string) => Promise<void>;
}

export interface IntakeResult {
  file: string;
  originalTitle?: string;
  shelf?: string;
  title?: string;
  author?: string;
  url?: string;
  pageOffset?: number;
}

const SUPPORTED_EXTENSIONS = new Set([".pdf", ".epub", ".md", ".markdown", ".txt"]);
const MAX_BYTES = 500 * 1024 * 1024;
const SMALL_PDF_PAGES = 60;

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function extensionOf(path: string): string {
  return extname(path).toLowerCase();
}

function hashFile(path: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("error", rejectPromise);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolvePromise(hash.digest("hex")));
  });
}

async function walkFiles(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort(compareText);
}

async function validateSource(sourcePath: string): Promise<{ size: number; ext: string }> {
  const ext = extensionOf(sourcePath);
  if (!SUPPORTED_EXTENSIONS.has(ext)) throw new Error("现在只收 PDF、epub、Markdown");
  let info;
  try {
    info = await stat(sourcePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw new Error(`文件不存在：${sourcePath}`);
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`读不了这个文件：${detail}`);
  }
  if (info.isDirectory()) throw new Error(`这是目录，不是文件：${sourcePath}`);
  if (!info.isFile()) throw new Error(`不是普通文件：${sourcePath}`);
  if (info.size === 0) throw new Error(`文件是空的：${sourcePath}`);
  if (info.size > MAX_BYTES) throw new Error(`文件太大（超过 500 MB）：${sourcePath}`);
  return { size: info.size, ext };
}

async function insideVault(vault: string, sourceReal: string): Promise<string | null> {
  let vaultReal: string;
  try {
    vaultReal = await realpath(vault);
  } catch {
    return null;
  }
  for (const root of ["raw", "clippings"]) {
    let rootReal: string;
    try {
      rootReal = await realpath(join(vault, root));
    } catch {
      continue;
    }
    if (!sourceReal.startsWith(`${rootReal}${sep}`)) continue;
    const rel = toPosix(relative(vaultReal, sourceReal));
    if (rel.startsWith("raw/") || rel.startsWith("clippings/")) return rel;
  }
  return null;
}

async function findDuplicate(vault: string, size: number, hash: string): Promise<string | null> {
  for (const file of await walkFiles(join(vault, "raw"))) {
    let info;
    try {
      info = await stat(file);
    } catch {
      continue;
    }
    if (info.size !== size) continue;
    if ((await hashFile(file)) === hash) return toPosix(relative(vault, file));
  }
  return null;
}

async function chooseDir(
  sourcePath: string,
  ext: string,
  exec: RunExecFile,
): Promise<string> {
  if (ext === ".epub") return "raw/books";
  if (ext !== ".pdf") return "raw/articles";
  const info = await readPdfInfo(sourcePath, exec);
  return info.pages <= SMALL_PDF_PAGES ? "raw/papers" : "raw/books";
}

function slugOf(name: string, hash: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? `material-${hash.slice(0, 8)}` : slug;
}

function nextTarget(
  vault: string,
  dirRel: string,
  slug: string,
  ext: string,
): { target: string; rel: string } {
  for (let index = 1; ; index += 1) {
    const name = `${slug}${index === 1 ? "" : `-${index}`}${ext}`;
    const rel = `${dirRel}/${name}`;
    const target = join(vault, dirRel, name);
    if (!existsSync(target)) return { target, rel };
  }
}

async function copyAtomic(
  source: string,
  target: string,
  copy: (source: string, dest: string) => Promise<void>,
): Promise<void> {
  const dir = dirname(target);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.${basename(target)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await copy(source, tmp);
    await rename(tmp, target);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      void 0;
    }
    throw error;
  }
}

export async function intakeFile(
  vault: string,
  sourcePath: string,
  options: IntakeOptions = {},
): Promise<IntakeResult> {
  const exec = options.exec ?? execFile;
  const copy = options.copy ?? copyFile;
  const { size, ext } = await validateSource(sourcePath);
  const sourceReal = await realpath(sourcePath);
  let file = await insideVault(vault, sourceReal);
  if (file === null) {
    const hash = await hashFile(sourcePath);
    const duplicate = await findDuplicate(vault, size, hash);
    if (duplicate !== null) {
      file = duplicate;
    } else {
      const dirRel = await chooseDir(sourcePath, ext, exec);
      const slug = slugOf(basename(sourcePath, extname(sourcePath)), hash);
      const target = nextTarget(vault, dirRel, slug, ext);
      await copyAtomic(sourcePath, target.target, copy);
      file = target.rel;
    }
  }
  const result: IntakeResult = { file, originalTitle: fileNameTitle(sourcePath) };
  const shelf = matchShelfPage(vault, file);
  if (shelf !== null) {
    result.shelf = shelf.slug;
    result.title = shelf.title;
    result.pageOffset = shelf.pageOffset ?? 0;
    return result;
  }
  const paper = matchPaperPage(vault, file);
  if (paper !== null) {
    if (paper.title !== "") result.title = paper.title;
    if (paper.authors !== "") result.author = paper.authors;
    if (paper.url !== "") result.url = paper.url;
  }
  return result;
}
