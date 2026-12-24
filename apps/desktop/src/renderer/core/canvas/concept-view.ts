import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import type { ConceptXuegen } from "@shared/canvas-concept.js";
import { conceptBodyFromMarkdown, isConceptNode } from "@shared/canvas-concept.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { SessionGroup } from "../board/session-list.js";
import { materialKindOf, materialOf, type MaterialKind } from "./material-view.js";
import { conceptStrings } from "./concept-strings.js";

const WIKILINK_RE = /\[\[([^\]|\n]+?)(?:\|[^\]\n]+?)?\]\]/g;
const LESSON_TITLE_RE = /^((?:R\d+-)?D\d+)(?:\s+(.*))?$/;

export function conceptOf(node: CanvasDocNode): ConceptXuegen | null {
  if (!isConceptNode(node)) return null;
  return node.xuegen as ConceptXuegen;
}

export function normalizeConceptPages(pages: string | null): string | null {
  if (pages === null) return null;
  const text = pages.trim();
  if (text === "") return null;
  if (/^pp?\./i.test(text)) return text.replace(/^pp?\.\s*/i, "p.");
  if (/^\d/.test(text)) return `p.${text}`;
  return text;
}

const LESSON_META_MAX = 12;

function lessonMetaDisplay(lesson: string): string {
  const chars = [...lesson];
  if (chars.length <= LESSON_META_MAX) return lesson;
  return `${chars.slice(0, LESSON_META_MAX - 1).join("")}…`;
}

function conceptMetaParts(concept: ConceptXuegen, lesson: string | null): string[] {
  const parts: string[] = [];
  if (concept.section !== null && concept.section.trim() !== "") parts.push(concept.section.trim());
  if (lesson !== null && lesson.trim() !== "") {
    parts.push(conceptStrings.lessonLearned(lesson.trim()));
  }
  const pages = normalizeConceptPages(concept.pages);
  if (pages !== null) parts.push(pages);
  return parts;
}

export function conceptMetaText(concept: ConceptXuegen): string {
  const lesson = concept.lesson === null ? null : lessonMetaDisplay(concept.lesson.trim());
  return conceptMetaParts(concept, lesson).join(" · ");
}

export function conceptMetaTitle(concept: ConceptXuegen): string {
  return conceptMetaParts(concept, concept.lesson).join(" · ");
}

export function conceptDefinitionFromMarkdown(markdown: string): string {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) =>
    /^##\s+(?:Definition|定义)(?:\s|$)/i.test(line.trim()),
  );
  if (start === -1) return "";
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (/^#{1,6}\s/.test(trimmed)) break;
    if (trimmed === "") {
      if (block.length > 0) break;
      continue;
    }
    block.push(trimmed);
  }
  return block.join("\n").trim();
}

export function conceptBody(markdown: string): string {
  return conceptBodyFromMarkdown(markdown);
}

export function normalizeConceptTarget(target: string): string {
  let decoded = target.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    void 0;
  }
  const withoutFragment = decoded.split("#")[0] ?? decoded;
  const withoutLeading = withoutFragment.replace(/^\/+/, "");
  const withWiki = withoutLeading.startsWith("wiki/") ? withoutLeading : `wiki/${withoutLeading}`;
  return withWiki.endsWith(".md") ? withWiki : `${withWiki}.md`;
}

export function conceptLinksFromMarkdown(markdown: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  WIKILINK_RE.lastIndex = 0;
  for (const match of markdown.matchAll(WIKILINK_RE)) {
    const raw = (match[1] ?? "").trim();
    if (raw === "") continue;
    const target = normalizeConceptTarget(raw);
    if (seen.has(target)) continue;
    seen.add(target);
    out.push(target);
  }
  return out;
}

export interface RelatedConcept {
  id: string;
  title: string;
}

export function relatedConcepts(
  doc: CanvasDoc,
  sourceId: string | null,
  links: readonly string[],
): RelatedConcept[] {
  const out: RelatedConcept[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const target = normalizeConceptTarget(link);
    for (const node of doc.nodes) {
      if (node.id === sourceId || seen.has(node.id)) continue;
      const concept = conceptOf(node);
      if (concept === null) continue;
      if (normalizeConceptTarget(concept.path) !== target) continue;
      seen.add(node.id);
      out.push({ id: node.id, title: concept.title });
      break;
    }
  }
  return out;
}

export function conceptToneMap(doc: CanvasDoc): Map<string, SectionTone> {
  const groups = new Map<string, number>();
  const out = new Map<string, SectionTone>();
  for (const node of doc.nodes) {
    const concept = conceptOf(node);
    if (concept === null) continue;
    const key = `${concept.course}\u0000${concept.chapter ?? ""}`;
    let index = groups.get(key);
    if (index === undefined) {
      index = groups.size;
      groups.set(key, index);
    }
    out.set(node.id, ((index % 4) + 1) as SectionTone);
  }
  return out;
}

export function conceptMaterialMap(doc: CanvasDoc): Map<string, Map<string, CanvasDocNode>> {
  const out = new Map<string, Map<string, CanvasDocNode>>();
  for (const node of doc.nodes) {
    const concept = conceptOf(node);
    if (concept === null) continue;
    if (typeof concept.material !== "string" || !Array.isArray(concept.sections)) continue;
    let sections = out.get(concept.material);
    if (sections === undefined) {
      sections = new Map<string, CanvasDocNode>();
      out.set(concept.material, sections);
    }
    for (const sectionId of concept.sections) {
      if (typeof sectionId !== "string" || sections.has(sectionId)) continue;
      sections.set(sectionId, node);
    }
  }
  return out;
}

export interface ConceptMaterialInfo {
  file: string;
  kind: MaterialKind;
}

export function conceptMaterialInfo(doc: CanvasDoc): Map<string, ConceptMaterialInfo> {
  const materials = new Map<string, ConceptMaterialInfo>();
  let first: ConceptMaterialInfo | null = null;
  for (const node of doc.nodes) {
    const material = materialOf(node);
    if (material === null) continue;
    const info = { file: material.file, kind: materialKindOf(material) };
    materials.set(node.id, info);
    first ??= info;
  }
  const out = new Map<string, ConceptMaterialInfo>();
  for (const node of doc.nodes) {
    const concept = conceptOf(node);
    if (concept === null) continue;
    if (typeof concept.material === "string") {
      const info = materials.get(concept.material);
      if (info !== undefined) out.set(node.id, info);
      continue;
    }
    if (first !== null) out.set(node.id, first);
  }
  return out;
}

export function lessonOfSessionRow(title: string): string | null {
  const match = LESSON_TITLE_RE.exec(title.trim());
  return match?.[1] ?? null;
}

export function conceptSessionFile(
  node: CanvasDocNode,
  groups: readonly SessionGroup[],
): string | null {
  const concept = conceptOf(node);
  if (concept === null) return null;
  const hasLesson = concept.lesson !== null && concept.lesson.trim() !== "";
  const hasDate = concept.lessonDate !== null && concept.lessonDate.trim() !== "";
  if (!hasLesson && !hasDate) return null;
  for (const group of groups) {
    for (const row of group.rows) {
      if (row.kind !== "course" || row.slug !== concept.course) continue;
      if (hasLesson) {
        if (lessonOfSessionRow(row.title) !== concept.lesson?.trim()) continue;
      } else if (group.date !== concept.lessonDate?.trim()) {
        continue;
      }
      return row.file;
    }
  }
  return null;
}
