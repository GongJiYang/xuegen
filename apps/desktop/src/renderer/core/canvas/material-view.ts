import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { MaterialFormat, MaterialSection, MaterialSource, MaterialStatus, MaterialXuegen } from "@shared/material.js";
import { pagesLabel } from "@shared/book-pages.js";
import { canvasStrings } from "./strings.js";

export type MaterialKind = "book" | "paper" | "web" | "article";

export interface MaterialSectionGroup {
  top: MaterialSection;
  children: MaterialSection[];
  subchildren: Record<string, MaterialSection[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/);
  const last = parts[parts.length - 1] ?? "";
  return last === "" ? path : last;
}

function isFormat(value: unknown): value is MaterialFormat {
  return value === "pdf" || value === "epub" || value === "md";
}

function isStatus(value: unknown): value is MaterialStatus {
  return value === "ready" || value === "needs-model" || value === "no-text";
}

function sectionOf(value: unknown, index: number): MaterialSection | null {
  if (!isRecord(value)) return null;
  if (value.level !== 1 && value.level !== 2 && value.level !== 3) return null;
  if (typeof value.title !== "string" || value.title === "") return null;
  const id = typeof value.id === "string" && value.id !== "" ? value.id : `s${index + 1}`;
  const section: MaterialSection = { id, level: value.level, title: value.title };
  if (typeof value.from === "number" && Number.isInteger(value.from)) section.from = value.from;
  if (typeof value.to === "number" && Number.isInteger(value.to)) section.to = value.to;
  if (typeof value.href === "string" && value.href !== "") section.href = value.href;
  return section;
}

export function materialOf(node: CanvasDocNode): MaterialXuegen | null {
  const raw = node.xuegen as Record<string, unknown>;
  if (raw.kind !== "material") return null;
  if (typeof raw.file !== "string" || raw.file === "") return null;
  const format = isFormat(raw.format) ? raw.format : "md";
  const status = isStatus(raw.status) ? raw.status : "ready";
  const title = typeof raw.title === "string" && raw.title !== "" ? raw.title : fileNameOf(raw.file);
  const sections = Array.isArray(raw.sections)
    ? raw.sections.flatMap((entry, index) => {
        const section = sectionOf(entry, index);
        return section === null ? [] : [section];
      })
    : [];
  const material: MaterialXuegen = { kind: "material", format, title, file: raw.file, status, sections };
  if (typeof raw.author === "string" && raw.author !== "") material.author = raw.author;
  if (typeof raw.shelf === "string" && raw.shelf !== "") material.shelf = raw.shelf;
  if (typeof raw.pageOffset === "number" && Number.isInteger(raw.pageOffset)) material.pageOffset = raw.pageOffset;
  if (typeof raw.url === "string" && raw.url !== "") material.url = raw.url;
  if (typeof raw.pages === "number" && Number.isInteger(raw.pages) && raw.pages > 0) material.pages = raw.pages;
  if (raw.splitBy === "model") material.splitBy = "model";
  return material;
}

export function materialKindOf(material: MaterialXuegen): MaterialKind {
  if (material.format === "md" && material.url !== undefined && material.url !== "") return "web";
  if (material.format === "epub") return "book";
  if (material.format === "pdf") {
    return material.pages !== undefined && material.pages > 60 ? "book" : "paper";
  }
  return "article";
}

export function materialMeta(material: MaterialXuegen): string {
  const hasOutline = material.status === "ready" && material.sections.length > 1;
  if (hasOutline) {
    if (material.pages === undefined) return `${material.sections.length} 节`;
    return `${material.sections.length} 节 · 共 ${material.pages} 页`;
  }
  if (material.pages !== undefined) return `共 ${material.pages} 页`;
  return canvasStrings.materialKinds[materialKindOf(material)];
}

export function sectionGroups(sections: readonly MaterialSection[]): MaterialSectionGroup[] {
  const groups: MaterialSectionGroup[] = [];
  for (const section of sections) {
    if (section.level === 1) {
      groups.push({ top: section, children: [], subchildren: {} });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last === undefined) {
      groups.push({ top: section, children: [], subchildren: {} });
      continue;
    }
    if (section.level === 2) {
      last.children.push(section);
      continue;
    }
    const parent = last.children[last.children.length - 1];
    const parentId = parent?.id ?? last.top.id;
    const list = last.subchildren[parentId] ?? [];
    list.push(section);
    last.subchildren[parentId] = list;
  }
  return groups;
}

export function sectionRange(
  section: MaterialSection,
  format: MaterialFormat,
  pageOffset?: number,
): string | null {
  if (format !== "pdf") return null;
  if (section.from === undefined) return null;
  const to = section.to === undefined ? section.from : section.to;
  return pagesLabel({ format, pageOffset, range: { from: section.from, to } });
}

export function placeholderTitleOf(source: MaterialSource, givenTitle?: string): string {
  if ("path" in source) return fileNameOf(source.path);
  if ("file" in source) return fileNameOf(source.file);
  if ("shelf" in source) return givenTitle ?? source.shelf;
  return givenTitle ?? source.title ?? source.url;
}

export function sameMaterialXuegen(left: MaterialXuegen, right: MaterialXuegen): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
