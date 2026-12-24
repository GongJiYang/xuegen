import type { MaterialXuegen } from "@shared/material.js";
import { materialMeta } from "./material-view.js";
import type { SectionProgress } from "./teach-view.js";

const FAR_PAD_TOP = 14;
const FAR_PAD_BOTTOM = 10;
const FAR_PAD_SIDE = 12;
const FAR_TITLE_RATIO = 1.3;
const FAR_LESSON_TITLE_SIZE = 15;
const FAR_MATERIAL_TITLE_SIZE = 16;
const FAR_SMALL_TITLE_SIZE = 13;
const FAR_BODY_LINE = 18;
const FAR_LESSON_GAP = 8;
const FAR_MATERIAL_GAP = 4;
const FAR_TITLE_MAX = 3;
const FAR_TITLE_MARGIN = 1.1;

export interface FarTitleFit {
  titleLines: number;
  titleSmall: boolean;
}

export interface FarLessonFit extends FarTitleFit {
  summaryLines: number;
}

export interface FarMaterialFit extends FarTitleFit {
  metaLines: number;
}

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

function glyphWidth(char: string, fontSize: number): number {
  const code = char.codePointAt(0) ?? 0;
  if (code >= 0x2e80) return fontSize;
  if (char === " ") return fontSize * 0.3;
  if (/[A-Z]/.test(char)) return fontSize * 0.68;
  return fontSize * 0.56;
}

function textWidth(text: string, fontSize: number): number {
  let total = 0;
  for (const char of text) total += glyphWidth(char, fontSize);
  return total;
}

function estimateTitleLines(title: string, widthPx: number, fontSize: number): number {
  const trimmed = title.trim();
  if (trimmed === "") return 1;
  if (widthPx <= 0) return FAR_TITLE_MAX + 1;
  const lines = Math.ceil((textWidth(trimmed, fontSize) * FAR_TITLE_MARGIN) / widthPx);
  return Math.max(1, lines);
}

export function farWholeLines(
  cardHeight: number,
  scale: number,
  lineHeight: number,
  usedHeight = 0,
): number {
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return 0;
  const available = cardHeight * scale - FAR_PAD_TOP - FAR_PAD_BOTTOM - usedHeight;
  if (!Number.isFinite(available) || available <= 0) return 0;
  return Math.floor((available + 1e-6) / lineHeight);
}

function fitTitle(
  title: string,
  cardWidth: number,
  cardHeight: number,
  scale: number,
  baseSize: number,
  minLines = 0,
): FarTitleFit {
  const widthPx = Math.max(0, cardWidth * scale - 2 * FAR_PAD_SIDE);
  const allowedAt = (size: number): number =>
    Math.min(FAR_TITLE_MAX, farWholeLines(cardHeight, scale, size * FAR_TITLE_RATIO));
  const baseLines = estimateTitleLines(title, widthPx, baseSize);
  const baseAllowed = allowedAt(baseSize);
  if (baseLines <= baseAllowed) {
    return { titleLines: Math.max(minLines, baseLines), titleSmall: false };
  }
  const smallLines = estimateTitleLines(title, widthPx, FAR_SMALL_TITLE_SIZE);
  const smallAllowed = allowedAt(FAR_SMALL_TITLE_SIZE);
  return {
    titleLines: Math.max(minLines, Math.min(FAR_TITLE_MAX, smallAllowed, smallLines)),
    titleSmall: true,
  };
}

export function farLessonFit(input: {
  cardHeight: number;
  cardWidth: number;
  scale: number;
  title: string;
  summary: string;
  minTitleLines?: number;
}): FarLessonFit {
  const title = fitTitle(
    input.title,
    input.cardWidth,
    input.cardHeight,
    input.scale,
    FAR_LESSON_TITLE_SIZE,
    input.minTitleLines ?? 0,
  );
  const size = title.titleSmall ? FAR_SMALL_TITLE_SIZE : FAR_LESSON_TITLE_SIZE;
  const used =
    title.titleLines > 0 ? title.titleLines * size * FAR_TITLE_RATIO + FAR_LESSON_GAP : 0;
  const available = farWholeLines(input.cardHeight, input.scale, FAR_BODY_LINE, used);
  let summaryLines = input.summary.trim() === "" ? 0 : available;
  if (summaryLines > 0 && title.titleLines >= 2) summaryLines = Math.max(0, summaryLines - 1);
  return { ...title, summaryLines };
}

export function farAnswerFit(input: {
  cardHeight: number;
  cardWidth: number;
  scale: number;
  title: string;
  summary: string;
}): FarLessonFit {
  const markScreen = 18;
  const cardHeight = Math.max(0, input.cardHeight - (input.scale > 0 ? markScreen / input.scale : 0));
  return farLessonFit({ ...input, cardHeight });
}

export function farMaterialFit(input: {
  cardHeight: number;
  cardWidth: number;
  scale: number;
  title: string;
}): FarMaterialFit {
  const title = fitTitle(
    input.title,
    input.cardWidth,
    input.cardHeight,
    input.scale,
    FAR_MATERIAL_TITLE_SIZE,
  );
  const size = title.titleSmall ? FAR_SMALL_TITLE_SIZE : FAR_MATERIAL_TITLE_SIZE;
  const used =
    title.titleLines > 0 ? title.titleLines * size * FAR_TITLE_RATIO + FAR_MATERIAL_GAP : 0;
  const available = farWholeLines(input.cardHeight, input.scale, FAR_BODY_LINE, used);
  return { ...title, metaLines: available >= 1 ? 1 : 0 };
}

export function fitFarMeta(full: string, short: string, widthPx: number): string {
  if (full === short) return full;
  if (widthPx <= 0) return short;
  return textWidth(full, 12) <= widthPx ? full : short;
}

export function materialFarMetaShort(material: MaterialXuegen): string {
  const sections = material.sections;
  if (sections.length <= 1) return materialMeta(material);
  return `${sections.length} 节`;
}
