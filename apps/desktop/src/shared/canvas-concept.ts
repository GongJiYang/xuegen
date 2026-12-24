import type { CanvasDocNode, CanvasNodeXuegen } from "./canvas-doc-types.js";

export const CONCEPT_KIND = "concept";
export const CONCEPT_PATH_PREFIX = "wiki/knowledge/concepts/";
export const CONCEPT_WIDTH = 480;
export const CONCEPT_HEIGHT = 200;
export const CONCEPT_SUMMARY_MAX = 200;
export const CONCEPT_TEXT_MAX = 6000;

export type CardLikeKind = "card" | "answer" | "concept";

export interface ConceptXuegen extends CanvasNodeXuegen {
  kind: "concept";
  path: string;
  title: string;
  summary: string;
  course: string;
  chapter: string | null;
  section: string | null;
  pages: string | null;
  lesson: string | null;
  lessonDate: string | null;
  material?: string;
  sections?: string[];
  open?: boolean;
}

export interface ConceptCardFields {
  path: string;
  title: string;
  summary: string;
  course: string;
  chapter: string | null;
  section: string | null;
  pages: string | null;
  lesson: string | null;
  lessonDate: string | null;
  material?: string;
  sections?: string[];
}

export function isCardKind(kind: unknown): kind is CardLikeKind {
  return kind === "card" || kind === "answer" || kind === "concept";
}

export function isCardNode(node: CanvasDocNode): boolean {
  if (node.xuegen.kind === "concept") return isConceptNode(node);
  return node.xuegen.kind === "card" || node.xuegen.kind === "answer";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isConceptPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length <= CONCEPT_PATH_PREFIX.length || value.length > 1024) {
    return false;
  }
  if (!value.startsWith(CONCEPT_PATH_PREFIX) || !value.endsWith(".md")) return false;
  if (value.includes("\\") || value.includes("\0") || value.includes("\r") || value.includes("\n")) {
    return false;
  }
  const rest = value.slice(CONCEPT_PATH_PREFIX.length);
  if (rest === ".md" || rest.startsWith("/") || rest.startsWith(".")) return false;
  const parts = value.split("/");
  if (parts.some((part) => part === "" || part === "." || part === ".." || part.startsWith("."))) {
    return false;
  }
  return true;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value.length <= 4000);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 400 && value.every((item) => typeof item === "string" && item.length > 0);
}

export function isConceptXuegen(value: unknown): value is ConceptXuegen {
  if (!isRecord(value) || value.kind !== CONCEPT_KIND) return false;
  if (!isConceptPath(value.path)) return false;
  if (typeof value.title !== "string" || value.title.length === 0 || value.title.length > 400) return false;
  if (typeof value.summary !== "string" || [...value.summary].length > CONCEPT_SUMMARY_MAX) return false;
  if (typeof value.course !== "string" || value.course.length === 0 || value.course.length > 200) return false;
  if (!isNullableString(value.chapter) || !isNullableString(value.section)) return false;
  if (!isNullableString(value.pages) || !isNullableString(value.lesson) || !isNullableString(value.lessonDate)) {
    return false;
  }
  if (value.material !== undefined && (typeof value.material !== "string" || value.material.length === 0)) {
    return false;
  }
  if (value.sections !== undefined && !isStringArray(value.sections)) return false;
  if (value.open !== undefined && typeof value.open !== "boolean") return false;
  return true;
}

export function isConceptNode(node: CanvasDocNode): boolean {
  if (node.type !== "file" || node.xuegen.kind !== CONCEPT_KIND) return false;
  if (!isConceptPath(node.file)) return false;
  if (!isConceptXuegen(node.xuegen)) return false;
  return node.file === node.xuegen.path;
}

export function buildConceptNode(input: { id: string; x: number; y: number } & ConceptCardFields): CanvasDocNode {
  const xuegen: ConceptXuegen = {
    kind: "concept",
    path: input.path,
    title: input.title,
    summary: input.summary,
    course: input.course,
    chapter: input.chapter,
    section: input.section,
    pages: input.pages,
    lesson: input.lesson,
    lessonDate: input.lessonDate,
    ...(input.material === undefined ? {} : { material: input.material }),
    ...(input.sections === undefined ? {} : { sections: input.sections }),
  };
  return {
    id: input.id,
    type: "file",
    file: input.path,
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: CONCEPT_WIDTH,
    height: CONCEPT_HEIGHT,
    xuegen,
  };
}

export function parsePagesLabel(label: string | null): { from: number; to: number }[] {
  if (label === null || label === "") return [];
  const out: { from: number; to: number }[] = [];
  const re = /pp?\.\s*(\d+(?:\s*[–-]\s*\d+)?(?:[、,，]\s*\d+(?:\s*[–-]\s*\d+)?)*)/g;
  for (const match of label.matchAll(re)) {
    for (const part of (match[1] ?? "").split(/[、,，]/)) {
      const pages = part.trim().match(/^(\d+)(?:\s*[–-]\s*(\d+))?$/);
      if (pages === null) continue;
      const from = Number(pages[1]);
      const to = pages[2] === undefined ? from : Number(pages[2]);
      if (Number.isFinite(from) && Number.isFinite(to)) out.push({ from, to });
    }
  }
  return out;
}

export function clipSummary(value: string): string {
  const chars = [...value.trim()];
  if (chars.length <= CONCEPT_SUMMARY_MAX) return chars.join("");
  return `${chars.slice(0, CONCEPT_SUMMARY_MAX - 1).join("")}…`;
}

function stripFrontmatter(markdown: string): string {
  const text = markdown.replace(/^\uFEFF/, "");
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return text;
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end === -1) return text;
  return lines.slice(end + 1).join("\n");
}

export function conceptBodyFromMarkdown(markdown: string): string {
  const lines = stripFrontmatter(markdown).split("\n");
  const out: string[] = [];
  let skipped = false;
  let removedH1 = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^##\s+/.test(trimmed)) {
      const heading = trimmed.replace(/^##\s+/, "").trim().toLowerCase();
      skipped = heading === "sources" || heading === "related concepts";
      if (skipped) continue;
    }
    if (skipped) continue;
    if (!removedH1 && /^#\s+/.test(trimmed)) {
      removedH1 = true;
      continue;
    }
    out.push(line);
  }
  const text = out.join("\n").trim();
  return [...text].slice(0, CONCEPT_TEXT_MAX).join("");
}
