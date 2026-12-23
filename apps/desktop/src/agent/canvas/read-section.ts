import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import { commandFailure, runCommand, runPoppler } from "../material/exec.js";
import { readPdfInfo } from "../material/outline.js";
import { decodeEntities } from "../material/xml.js";

export const TEACH_SECTION_CHARS = 60000;
export const TEACH_SECTION_MAX_PAGES = 40;

export interface TeachPageRange {
  from?: number;
  to?: number;
}

function capText(text: string): string {
  return text.slice(0, TEACH_SECTION_CHARS);
}

function stripHtml(text: string): string {
  return decodeEntities(
    text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " "),
  ).trim();
}

function validateMaterialFile(file: string): string {
  if (file === "" || file.startsWith("/") || file.split("/").includes("..")) {
    throw new Error("资料文件路径不合法");
  }
  if (!file.startsWith("raw/") && !file.startsWith("clippings/")) {
    throw new Error("资料文件要在库里的 raw/ 或 clippings/ 下");
  }
  return file;
}

function sectionPageBounds(material: MaterialXuegen, section: MaterialSection, total: number): { from: number; to: number } {
  const from = section.from ?? 1;
  const to = section.to ?? total;
  if (from < 1 || to < from || to > total) {
    throw new Error("这一节的页码不对");
  }
  return { from, to };
}

async function readPdfSection(
  vault: string,
  material: MaterialXuegen,
  section: MaterialSection,
  range: TeachPageRange | undefined,
  exec: RunExecFile,
): Promise<string> {
  const file = validateMaterialFile(material.file);
  const filePath = join(vault, file);
  const total =
    typeof material.pages === "number" && Number.isInteger(material.pages) && material.pages > 0
      ? material.pages
      : (await readPdfInfo(filePath, exec)).pages;
  const bounds = sectionPageBounds(material, section, total);
  const count = bounds.to - bounds.from + 1;
  if (count > TEACH_SECTION_MAX_PAGES) {
    throw new Error(`这一节太长了（${count} 页），点里面更小的小节讲`);
  }
  const from = range?.from !== undefined ? Math.max(bounds.from, range.from) : bounds.from;
  const to = range?.to !== undefined ? Math.min(bounds.to, range.to) : bounds.to;
  if (from > to) throw new Error("这一节没有要读的页");
  const result = await runPoppler(exec, "pdftotext", ["-layout", "-f", String(from), "-l", String(to), filePath, "-"]);
  if (!result.ok) throw new Error(`读不了这个 PDF：${commandFailure(result)}`);
  const parts = result.stdout.split("\f");
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  if (!parts.some((part) => part.trim() !== "")) throw new Error("这几页读不出文字");
  const body = parts
    .map((part, index) => `【第 ${from + index} 页】\n${part.trim()}`)
    .join("\n");
  return capText(body);
}

async function readMarkdownSection(
  vault: string,
  material: MaterialXuegen,
  section: MaterialSection,
  range: TeachPageRange | undefined,
): Promise<string> {
  const file = validateMaterialFile(material.file);
  const text = await readFile(join(vault, file), "utf8");
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const boundsFrom = section.from ?? 1;
  const boundsTo = section.to ?? lines.length;
  const from = range?.from !== undefined ? Math.max(boundsFrom, range.from) : boundsFrom;
  const to = range?.to !== undefined ? Math.min(boundsTo, range.to) : boundsTo;
  const sliced = lines.slice(Math.max(0, from - 1), Math.max(0, to));
  if (sliced.join("\n").trim() === "") throw new Error("这几页读不出文字");
  const body = sliced
    .map((line, index) =>
      index % 20 === 0 ? `【第 ${from + index} 行】\n${line}` : line,
    )
    .join("\n");
  return capText(body);
}

function splitHref(href: string): { file: string; anchor: string } {
  const hash = href.indexOf("#");
  if (hash === -1) return { file: href, anchor: "" };
  const file = href.slice(0, hash);
  const rawAnchor = href.slice(hash + 1).split("?")[0] ?? "";
  let anchor = rawAnchor;
  try {
    anchor = decodeURIComponent(rawAnchor);
  } catch {
    anchor = rawAnchor;
  }
  return { file, anchor };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findAnchor(html: string, anchor: string, startAt = 0): number {
  if (anchor === "") return -1;
  const escaped = escapeRegExp(anchor);
  const pattern = new RegExp(`\\b(?:id|name)\\s*=\\s*["']${escaped}["']`, "i");
  const slice = html.slice(startAt);
  const match = pattern.exec(slice);
  if (match === null) return -1;
  const absolute = startAt + match.index;
  const tagStart = html.lastIndexOf("<", absolute);
  return tagStart === -1 ? absolute : tagStart;
}

function nextSectionAnchor(material: MaterialXuegen, section: MaterialSection, file: string): string | null {
  const index = material.sections.findIndex((item) => item.id === section.id);
  for (let cursor = index + 1; cursor < material.sections.length; cursor += 1) {
    const candidate = material.sections[cursor];
    if (candidate === undefined) continue;
    const href = splitHref(candidate.href ?? "");
    if (href.file !== file) return null;
    if (href.anchor !== "" && href.anchor !== splitHref(section.href ?? "").anchor) return href.anchor;
  }
  return null;
}

async function readEpubSection(
  vault: string,
  material: MaterialXuegen,
  section: MaterialSection,
  exec: RunExecFile,
): Promise<string> {
  const file = validateMaterialFile(material.file);
  const href = splitHref(section.href ?? "");
  if (href.file === "") throw new Error("这一节没有文件");
  const result = await runCommand(exec, "unzip", ["-p", join(vault, file), href.file]);
  if (result.code === "ENOENT") throw new Error("没装 unzip，拆不了 epub");
  if (!result.ok) throw new Error(`epub 读不出来：${commandFailure(result)}`);
  let html = result.stdout;
  if (html.trim() === "") throw new Error("这几页读不出文字");
  if (href.anchor !== "") {
    const start = findAnchor(html, href.anchor);
    if (start !== -1) {
      const nextAnchor = nextSectionAnchor(material, section, href.file);
      const end = nextAnchor === null ? -1 : findAnchor(html, nextAnchor, start + 1);
      html = html.slice(start, end > start ? end : undefined);
    }
  }
  const text = stripHtml(html);
  if (text === "") throw new Error("这几页读不出文字");
  return capText(text);
}

export async function readSectionText(
  vault: string,
  material: MaterialXuegen,
  section: MaterialSection,
  range?: TeachPageRange,
  exec: RunExecFile = execFile,
): Promise<string> {
  if (material.format === "pdf") return readPdfSection(vault, material, section, range, exec);
  if (material.format === "md") return readMarkdownSection(vault, material, section, range);
  if (material.format === "epub") return readEpubSection(vault, material, section, exec);
  throw new Error("这份资料的格式读不了");
}

export function cardPageRange(
  material: MaterialXuegen,
  section: MaterialSection,
  pages: { from?: number; to?: number },
): TeachPageRange | undefined {
  if (material.format !== "pdf" && material.format !== "md") return undefined;
  if (pages.from === undefined && pages.to === undefined) return undefined;
  const boundsFrom = section.from ?? 1;
  const boundsTo = section.to ?? Math.max(boundsFrom, pages.to ?? pages.from ?? boundsFrom);
  const baseFrom = pages.from ?? boundsFrom;
  const baseTo = pages.to ?? baseFrom;
  const range: TeachPageRange = {};
  const from = Math.max(boundsFrom, baseFrom - 1);
  const to = Math.min(boundsTo, baseTo + 1);
  if (from <= to) {
    range.from = from;
    range.to = to;
  }
  return range;
}
