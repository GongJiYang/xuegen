import type { MaterialXuegen } from "@shared/material.js";
import { materialMeta } from "./material-view.js";
import type { SectionProgress } from "./teach-view.js";

export function stripSummaryMarks(text: string): string {
  return text
    .replace(/\$+([^$]*)\$+/g, "$1")
    .replace(/\$/g, "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function firstSentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  const match = trimmed.match(/^[\s\S]*?[。！？!?](?:[”"』」]?)/);
  return (match?.[0] ?? trimmed).trim();
}

export function lessonFarSummary(summary: string, paragraphs: readonly string[]): string {
  const source = summary.trim() !== "" ? summary : firstSentence(paragraphs[0] ?? "");
  return stripSummaryMarks(source);
}

export function materialFarMeta(
  material: MaterialXuegen,
  progress: Readonly<Record<string, SectionProgress>>,
): string {
  const sections = material.sections;
  if (sections.length <= 1) return materialMeta(material);
  const taught = sections.filter((section) => {
    const state = progress[section.id];
    return state !== undefined && state.status !== "none";
  }).length;
  return taught === 0 ? `${sections.length} 节` : `${sections.length} 节 · 讲过 ${taught} 节`;
}
