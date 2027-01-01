import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import {
  buildMaterialNode,
  cleanMaterialTitle,
  materialCanvasTitle,
  outlineToSections,
  type MaterialAddRequest,
  type MaterialAddResult,
  type MaterialSection,
  type MaterialSource,
  type MaterialStatus,
  type MaterialXuegen,
} from "../../shared/material.js";
import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import type { RunExecFile } from "../tools/run-script.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { extractOutline } from "./outline.js";
import { fileNameTitle } from "./file-title.js";
import { intakeFile, type IntakeResult } from "./intake.js";
import { readShelfPage, shelfTocItems, SLUG_RE } from "./wiki.js";
import { prepareUrlMaterial, type UrlMaterialOptions } from "./url-material.js";
import { urlKeyCandidates } from "./url-check.js";

export interface AddMaterialOptions {
  exec?: RunExecFile;
  now?: string;
  url?: UrlMaterialOptions;
  quiet?: true;
}

function isStatus(value: unknown): value is MaterialStatus {
  return value === "ready" || value === "needs-model" || value === "no-text";
}

function applySourceTitle(intake: IntakeResult, source: MaterialSource): IntakeResult {
  if ("url" in source && source.title !== undefined) {
    intake.title = cleanMaterialTitle(source.title);
  }
  return intake;
}

async function resolveSource(
  vault: string,
  source: MaterialSource,
  exec: RunExecFile,
  options: AddMaterialOptions,
): Promise<IntakeResult> {
  if ("path" in source) return intakeFile(vault, source.path, { exec });
  if ("url" in source) {
    const urlOptions: UrlMaterialOptions = { ...(options.url ?? {}) };
    if (options.now !== undefined) urlOptions.now = options.now;
    const prepared = await prepareUrlMaterial(vault, source.url, urlOptions);
    if (prepared.kind === "pdf") {
      try {
        const intake = await intakeFile(vault, prepared.path, { exec });
        intake.url = prepared.url;
        return applySourceTitle(intake, source);
      } finally {
        await prepared.cleanup();
      }
    }
    const intake = await intakeFile(vault, join(vault, prepared.file), { exec });
    intake.url = prepared.url;
    if (intake.title === undefined) intake.title = prepared.title;
    return applySourceTitle(intake, source);
  }
  if ("file" in source) {
    if (!source.file.startsWith("raw/") && !source.file.startsWith("clippings/")) {
      throw new Error("资料文件要在库里的 raw/ 或 clippings/ 下。");
    }
    if (source.file.split("/").includes("..")) throw new Error("资料路径不能含 ..。");
    return intakeFile(vault, join(vault, source.file), { exec });
  }
  if (!SLUG_RE.test(source.shelf)) throw new Error(`书页名不合法：${source.shelf}`);
  const shelf = readShelfPage(vault, source.shelf);
  if (shelf === null) throw new Error(`书房里没有 ${source.shelf}`);
  if (shelf.file === "") throw new Error(`《${shelf.title}》没有文件。`);
  const intake = await intakeFile(vault, join(vault, shelf.file), { exec });
  intake.shelf = shelf.slug;
  intake.title = shelf.title;
  intake.pageOffset = shelf.pageOffset ?? 0;
  return intake;
}

function existingUrlNode(doc: CanvasDoc, url: string): { id: string; status: MaterialStatus } | null {
  const keys = new Set(urlKeyCandidates(url));
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "material") continue;
    const stored = node.xuegen.url;
    if (typeof stored !== "string") continue;
    if (urlKeyCandidates(stored).some((key) => keys.has(key))) {
      return { id: node.id, status: isStatus(node.xuegen.status) ? node.xuegen.status : "ready" };
    }
  }
  return null;
}

function existingNode(doc: CanvasDoc, file: string): { id: string; status: MaterialStatus } | null {
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "material") continue;
    const candidate = node.xuegen.file;
    if (candidate !== file && node.file !== file) continue;
    return { id: node.id, status: isStatus(node.xuegen.status) ? node.xuegen.status : "ready" };
  }
  return null;
}

function nextNodeId(doc: CanvasDoc): string {
  const used = new Set(doc.nodes.map((node) => node.id));
  for (;;) {
    const id = randomUUID().replaceAll("-", "").slice(0, 8);
    if (!used.has(id)) return id;
  }
}

function xuegenOf(
  intake: IntakeResult,
  outline: Awaited<ReturnType<typeof extractOutline>>,
  title: string,
  status: MaterialStatus,
  sections: MaterialSection[],
): MaterialXuegen {
  const author = outline.author ?? intake.author;
  const xuegen: MaterialXuegen = {
    kind: "material",
    format: outline.format,
    title,
    file: intake.file,
    status,
    sections,
  };
  if (author !== undefined) xuegen.author = author;
  if (intake.shelf !== undefined) xuegen.shelf = intake.shelf;
  if (intake.url !== undefined) xuegen.url = intake.url;
  if (outline.pages !== undefined) xuegen.pages = outline.pages;
  return xuegen;
}

function titleOf(
  vault: string,
  intake: IntakeResult,
  outline: Awaited<ReturnType<typeof extractOutline>>,
): string {
  if (intake.title !== undefined) return intake.title;
  if (outline.format === "md") {
    const storedTitle = fileNameTitle(join(vault, intake.file));
    if (outline.title !== storedTitle) return outline.title;
    return intake.originalTitle ?? outline.title;
  }
  if (intake.originalTitle === undefined) return outline.title;
  const storedTitle = fileNameTitle(join(vault, intake.file));
  if (outline.title === storedTitle || basename(intake.file).startsWith("material-")) {
    return intake.originalTitle;
  }
  return outline.title;
}

export async function addMaterial(
  vault: string,
  request: MaterialAddRequest,
  options: AddMaterialOptions = {},
): Promise<MaterialAddResult> {
  const exec = options.exec ?? execFile;
  const doc = readCanvas(vault, request.id);
  if ("url" in request.source) {
    const reused = existingUrlNode(doc, request.source.url);
    if (reused !== null) return { nodeId: reused.id, status: reused.status, reused: true };
  }
  const intake = await resolveSource(vault, request.source, exec, options);
  const reused = existingNode(doc, intake.file);
  if (reused !== null) return { nodeId: reused.id, status: reused.status, reused: true };
  const outline = await extractOutline(join(vault, intake.file), exec);
  let sections = outline.sections;
  let status = outline.status;
  if (intake.shelf !== undefined && outline.format === "pdf" && status !== "ready" && outline.pages !== undefined) {
    const shelf = readShelfPage(vault, intake.shelf);
    if (shelf !== null) {
      const fromToc = outlineToSections(shelfTocItems(shelf.text, shelf.pageOffset ?? 0), outline.pages);
      if (fromToc.length > 0) {
        sections = fromToc;
        status = "ready";
      }
    }
  }
  const title = titleOf(vault, intake, outline);
  const nodeId = nextNodeId(doc);
  const node = buildMaterialNode({
    id: nodeId,
    x: request.x,
    y: request.y,
    xuegen: xuegenOf(intake, outline, title, status, sections),
  });
  const patch: CanvasPatch = { addNodes: [node], ...(options.quiet === true ? { quiet: true as const } : {}) };
  if (doc.xuegen.title.trim() === "") {
    const canvasTitle = materialCanvasTitle(title);
    if (canvasTitle !== "") patch.title = canvasTitle;
  }
  patchCanvas(vault, request.id, patch, options.now ?? new Date().toISOString());
  return { nodeId, status, reused: false };
}
