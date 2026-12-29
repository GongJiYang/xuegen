import type { CanvasDoc, CanvasDocNode } from "./canvas-doc-types.js";
import { isCanvasId } from "./canvas-doc.js";

export type MaterialFormat = "pdf" | "epub" | "md";
export type MaterialStatus = "ready" | "needs-model" | "no-text";

export interface MaterialSection {
  id: string;
  level: 1 | 2 | 3;
  title: string;
  from?: number;
  to?: number;
  href?: string;
}

export interface MaterialXuegen {
  kind: "material";
  format: MaterialFormat;
  title: string;
  author?: string;
  file: string;
  shelf?: string;
  pageOffset?: number;
  url?: string;
  pages?: number;
  status: MaterialStatus;
  sections: MaterialSection[];
  splitBy?: "model";
}

export interface OutlineItem {
  level: number;
  title: string;
  page?: number;
  from?: number;
  start?: number;
  href?: string;
}

export type MaterialSource = { path: string } | { shelf: string } | { file: string } | { url: string; title?: string };

export interface MaterialChoice {
  kind: "book" | "paper" | "file";
  title: string;
  subtitle: string;
  source: MaterialSource;
  missing?: true;
}

export interface MaterialAddRequest {
  kind: "canvas.addMaterial";
  id: string;
  source: MaterialSource;
  x: number;
  y: number;
}

export interface MaterialChoicesRequest {
  kind: "material.choices";
}

export interface MaterialOpenRequest {
  kind: "material.open";
  file: string;
}

export type MaterialRequest = MaterialAddRequest | MaterialChoicesRequest | MaterialOpenRequest;

export interface MaterialAddResult {
  nodeId: string;
  status: MaterialStatus;
  reused: boolean;
}

export interface MaterialResults {
  "canvas.addMaterial": MaterialAddResult;
  "material.choices": MaterialChoice[];
  "material.open": { file: string };
}

export const MATERIAL_WIDTH = 320;
export const MATERIAL_HEIGHT_MAX = 480;
export const MATERIAL_TEXT_MAX_LINES = 60;
export const MATERIAL_TITLE_MAX = 120;
export const MATERIAL_SECTION_LIMIT = 400;

export function cleanMaterialTitle(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(\p{N})\s+\./gu, "$1.")
    .slice(0, MATERIAL_TITLE_MAX);
}

function cleanTitle(value: string): string {
  return cleanMaterialTitle(value);
}

export function materialCanvasTitle(title: string): string {
  const trimmed = title.replace(/\s+/g, " ").trim();
  const chars = Array.from(trimmed);
  const max = 80;
  if (chars.length <= max) return trimmed;
  const head = chars.slice(0, max - 1).join("");
  const lastSpace = head.lastIndexOf(" ");
  if (lastSpace > 0) {
    const cut = head.slice(0, lastSpace).trimEnd();
    if (cut !== "") return `${cut}…`;
  }
  return `${head.trimEnd()}…`;
}

function pageOf(item: OutlineItem): number | null {
  const value = item.page ?? item.from ?? item.start;
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function trimToLimit(kept: { level: 1 | 2 | 3; title: string; page: number }[]): typeof kept {
  let chosen = kept;
  for (const deepest of [3, 2]) {
    if (chosen.length <= MATERIAL_SECTION_LIMIT) break;
    chosen = chosen.filter((item) => item.level < deepest);
  }
  if (chosen.length > MATERIAL_SECTION_LIMIT) chosen = chosen.slice(0, MATERIAL_SECTION_LIMIT);
  return chosen;
}

export function outlineToSections(items: readonly OutlineItem[], pages: number): MaterialSection[] {
  if (!Number.isInteger(pages) || pages < 1) return [];
  const kept: { level: 1 | 2 | 3; title: string; page: number }[] = [];
  const seen = new Set<string>();
  let lastPage = 0;
  for (const item of items) {
    if (!(item.level <= 3)) continue;
    const page = pageOf(item);
    if (page === null || page < 1 || page > pages) continue;
    if (page < lastPage) continue;
    const title = cleanTitle(item.title);
    if (title === "") continue;
    const key = `${page}\u0000${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lastPage = page;
    const level: 1 | 2 | 3 = item.level <= 1 ? 1 : item.level === 2 ? 2 : 3;
    kept.push({ level, title, page });
  }
  if (kept.length <= 1) return [];
  const chosen = trimToLimit(kept);
  if (chosen.length <= 1) return [];
  return chosen.map((item, index) => {
    let to = pages;
    for (let next = index + 1; next < chosen.length; next += 1) {
      const candidate = chosen[next];
      if (candidate !== undefined && candidate.level <= item.level) {
        to = candidate.page - 1;
        break;
      }
    }
    if (to < item.page) to = item.page;
    return { id: `s${index + 1}`, level: item.level, title: item.title, from: item.page, to };
  });
}

export function materialText(title: string, sections: readonly MaterialSection[]): string {
  const lines = [`# ${cleanTitle(title)}`];
  const maxSections = MATERIAL_TEXT_MAX_LINES - 1;
  const overflow = sections.length > maxSections;
  const visibleCount = overflow ? maxSections - 1 : sections.length;
  for (const section of sections.slice(0, visibleCount)) {
    const indent = section.level === 3 ? "    " : section.level === 2 ? "  " : "";
    lines.push(`${indent}- ${section.title}`);
  }
  if (overflow) lines.push(`…还有 ${sections.length - visibleCount} 节`);
  return lines.join("\n");
}

export function materialHeight(sectionCount: number): number {
  return Math.min(MATERIAL_HEIGHT_MAX, 120 + Math.max(1, sectionCount) * 24);
}

export function buildMaterialNode(input: {
  id: string;
  x: number;
  y: number;
  xuegen: MaterialXuegen;
}): CanvasDocNode {
  return {
    id: input.id,
    type: "text",
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: MATERIAL_WIDTH,
    height: materialHeight(input.xuegen.sections.length),
    text: materialText(input.xuegen.title, input.xuegen.sections),
    xuegen: { ...input.xuegen },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isAbsolutePath(value: string): boolean {
  if (value.length === 0 || value.length > 4096) return false;
  if (/[\r\n\0]/.test(value)) return false;
  return value.startsWith("/") || value.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(value);
}

export function isVaultFilePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096) return false;
  if (!value.startsWith("raw/") && !value.startsWith("clippings/")) return false;
  if (value.includes("\\") || value.includes("\0")) return false;
  return !value.split("/").includes("..");
}

function isSource(value: unknown): value is MaterialSource {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.includes("url")) {
    if (!hasOnlyKeys(value, ["url", "title"])) return false;
    const urlOk =
      typeof value.url === "string" &&
      value.url.trim() !== "" &&
      value.url.length <= 4096 &&
      !/[\r\n\0]/.test(value.url);
    if (!urlOk) return false;
    if (!("title" in value)) return true;
    return (
      typeof value.title === "string" &&
      value.title.trim() !== "" &&
      value.title.length <= MATERIAL_TITLE_MAX
    );
  }
  if (keys.length !== 1) return false;
  if (keys[0] === "path") return typeof value.path === "string" && isAbsolutePath(value.path);
  if (keys[0] === "shelf") {
    return typeof value.shelf === "string" && value.shelf.length <= 200 && /^[a-z0-9][a-z0-9-]*$/.test(value.shelf);
  }
  if (keys[0] === "file") return isVaultFilePath(value.file);
  return false;
}

export function isMaterialRequest(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === "material.choices") return Object.keys(value).length === 1;
  if (value.kind === "material.open") {
    return hasOnlyKeys(value, ["kind", "file"]) && isVaultFilePath(value.file);
  }
  if (value.kind !== "canvas.addMaterial") return false;
  if (!hasOnlyKeys(value, ["kind", "id", "source", "x", "y"])) return false;
  if (typeof value.id !== "string" || !isCanvasId(value.id)) return false;
  if (!isFiniteNumber(value.x) || !isFiniteNumber(value.y)) return false;
  return isSource(value.source);
}

export function materialPagesInfo(
  doc: CanvasDoc,
  materialId: string,
): { format?: MaterialFormat; pageOffset?: number } {
  const node = doc.nodes.find((item) => item.id === materialId);
  if (node === undefined || node.xuegen.kind !== "material") return {};
  const format = node.xuegen.format;
  if (format !== "pdf" && format !== "epub" && format !== "md") return {};
  const offset = node.xuegen.pageOffset;
  return {
    format,
    ...(typeof offset === "number" && Number.isFinite(offset) ? { pageOffset: offset } : {}),
  };
}
