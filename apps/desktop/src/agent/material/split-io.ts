import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import type { MaterialSection, MaterialXuegen } from "../../shared/material.js";
import { canvasPluginOn } from "../../shared/plugins.js";
import { materialText } from "../../shared/material.js";
import type { RunExecFile } from "../tools/run-script.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { sessionComplete } from "../exercise-complete.js";
import { commandFailure, runCommand, runPoppler } from "./exec.js";
import { readPdfInfo } from "./outline.js";
import type { MaterialSplitDeps, SplitComplete, SplitMaterial, SplitUnit } from "./split.js";
import { decodeEntities } from "./xml.js";

export const SPLIT_TEXT_CHARS = 120000;
export const SPLIT_PDF_PAGES = 40;

function capText(text: string): string {
  return text.slice(0, SPLIT_TEXT_CHARS);
}

function pageText(stdout: string): string {
  const parts = stdout.split("\f");
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  if (parts.length === 0) parts.push("");
  const body = parts
    .map((part, index) => `【第 ${index + 1} 页】\n${part.trim()}`)
    .join("\n");
  return capText(body);
}

function lineCount(text: string): number {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (normalized.endsWith("\n")) lines.pop();
  return Math.max(1, lines.length);
}

function stripHtml(text: string): string {
  return decodeEntities(
    text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " "),
  ).trim();
}

async function epubText(
  filePath: string,
  exec: RunExecFile,
): Promise<{ text: string; total: number; hrefs: string[] }> {
  const list = await runCommand(exec, "unzip", ["-Z1", filePath]);
  if (list.code === "ENOENT") throw new Error("没装 unzip，拆不了 epub");
  if (!list.ok) throw new Error(`epub 读不出来：${commandFailure(list)}`);
  const entries = list.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /\.(xhtml|html|htm)$/i.test(line))
    .filter((line) => !/(^|\/)(nav|toc)\.(xhtml|html|htm)$/i.test(line));
  const chunks: string[] = [];
  const hrefs: string[] = [];
  for (const entry of entries) {
    const result = await runCommand(exec, "unzip", ["-p", filePath, entry]);
    if (!result.ok) continue;
    const text = stripHtml(result.stdout);
    if (text === "") continue;
    hrefs.push(entry);
    chunks.push(`【第 ${hrefs.length} 章】\n${text}`);
  }
  if (chunks.length === 0) throw new Error("epub 读不出正文");
  return { text: capText(chunks.join("\n\n")), total: chunks.length, hrefs };
}

export async function readMaterialText(
  vault: string,
  xuegen: MaterialXuegen,
  exec: RunExecFile = execFile,
): Promise<SplitMaterial> {
  const file = xuegen.file;
  if (typeof file !== "string" || file === "" || file.startsWith("/") || file.split("/").includes("..")) {
    throw new Error("资料文件路径不合法");
  }
  if (!file.startsWith("raw/") && !file.startsWith("clippings/")) {
    throw new Error("资料文件要在库里的 raw/ 或 clippings/ 下");
  }
  const filePath = join(vault, file);
  const base = { title: xuegen.title, format: xuegen.format, status: xuegen.status };
  if (xuegen.format === "pdf") {
    const pages =
      typeof xuegen.pages === "number" && Number.isInteger(xuegen.pages) && xuegen.pages > 0
        ? xuegen.pages
        : (await readPdfInfo(filePath, exec)).pages;
    const last = Math.min(SPLIT_PDF_PAGES, pages);
    const result = await runPoppler(exec, "pdftotext", ["-layout", "-f", "1", "-l", String(last), filePath, "-"]);
    if (!result.ok) throw new Error(`读不了这个 PDF：${commandFailure(result)}`);
    return { ...base, pages, text: pageText(result.stdout), unit: "page", total: pages };
  }
  if (xuegen.format === "md") {
    const text = await readFile(filePath, "utf8");
    return { ...base, text: capText(text), unit: "line", total: lineCount(text) };
  }
  if (xuegen.format === "epub") {
    const book = await epubText(filePath, exec);
    return { ...base, text: book.text, unit: "chapter", total: book.total, hrefs: book.hrefs };
  }
  throw new Error("这份资料的格式拆不了");
}

export function saveMaterialSplit(
  vault: string,
  canvasId: string,
  nodeId: string,
  title: string,
  sections: MaterialSection[],
  now: string,
): void {
  const doc = readCanvas(vault, canvasId);
  const node = doc.nodes.find((item) => item.id === nodeId);
  if (node === undefined) throw new Error("画布里没有这个节点");
  if (node.xuegen.kind !== "material") throw new Error("这个节点不是资料");
  const text = materialText(title, sections);
  patchCanvas(
    vault,
    canvasId,
    {
      setNodes: [
        {
          id: nodeId,
          text,
          xuegen: { sections, status: "ready", splitBy: "model" },
        },
      ],
    },
    now,
  );
}

export interface MaterialSplitIoOptions {
  exec?: RunExecFile;
  complete?: SplitComplete;
}

export function materialSplitDeps(
  session: AgentSession,
  vault: string,
  options: MaterialSplitIoOptions = {},
): MaterialSplitDeps {
  const exec = options.exec ?? execFile;
  const complete = options.complete ?? sessionComplete(session);
  return {
    read: async (canvasId, nodeId) => {
      const doc = readCanvas(vault, canvasId);
      if (!canvasPluginOn(doc.xuegen.plugins, "teach")) throw new Error("这张画布关着讲课，没有拆");
      const node = doc.nodes.find((item) => item.id === nodeId);
      if (node === undefined) throw new Error("画布里没有这个节点");
      if (node.xuegen.kind !== "material") throw new Error("这个节点不是资料");
      const xuegen = node.xuegen as unknown as MaterialXuegen;
      if (xuegen.status !== "needs-model") throw new Error("这份资料不用再拆");
      return readMaterialText(vault, xuegen, exec);
    },
    complete,
    save: async (canvasId, nodeId, title, sections) => {
      saveMaterialSplit(vault, canvasId, nodeId, title, sections, new Date().toISOString());
    },
    now: () => new Date().toISOString(),
  };
}

export type { SplitUnit };
