import { clip } from "./clip.js";
import { isCanvasId, type CanvasDoc, type CanvasDocNode, type CanvasNodeXuegen } from "./canvas-doc.js";
import type { PlacementRect } from "./canvas-placement.js";
import { isSectionTone, type SectionTone } from "./canvas-tone.js";

export type GradeVerdict = "right" | "partial" | "wrong";

export interface CanvasAskRequest {
  type: "canvas-ask";
  requestId: string;
  canvasId: string;
  nodeId: string | null;
  question: string;
  quote?: string;
}

export type CanvasAskReply =
  | { type: "canvas-ask-reply"; requestId: string; ok: true; nodeId: string }
  | { type: "canvas-ask-reply"; requestId: string; ok: false; error: string };

export interface CanvasGradeRequest {
  type: "canvas-grade";
  requestId: string;
  canvasId: string;
  nodeId: string;
  answer: string;
}

export type CanvasGradeReply =
  | { type: "canvas-grade-reply"; requestId: string; ok: true; verdict: GradeVerdict; text: string }
  | { type: "canvas-grade-reply"; requestId: string; ok: false; error: string };

export interface CanvasAnswer {
  question: string;
  quote?: string;
  title: string;
  paragraphs: string[];
}

export interface AnswerSource {
  node: string | null;
  material?: string;
  section?: string;
}

export interface AnswerXuegen extends CanvasNodeXuegen {
  kind: "answer";
  answer: CanvasAnswer;
  summary: string;
  source: AnswerSource;
  tone?: SectionTone;
  at: string;
}

export interface CardTry {
  answer: string;
  verdict: GradeVerdict;
  text: string;
  at: string;
}

export const ASK_QUESTION_MAX = 1000;
export const ASK_QUOTE_MAX = 600;
export const ANSWER_PARAGRAPH_MAX = 6;
export const ANSWER_TOTAL_MAX = 900;
export const ANSWER_TITLE_MAX = 60;
export const ANSWER_SUMMARY_MAX = 200;
export const GRADE_ANSWER_MAX = 1000;
export const GRADE_TEXT_MAX = 200;
export const CARD_TRIES_MAX = 5;
export const ANSWER_CARD_WIDTH = 340;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShortId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && !/[\r\n\0]/.test(value);
}

function trimmedLength(value: string): number {
  return [...value.trim()].length;
}

function isBoundedText(value: unknown, max: number): value is string {
  if (typeof value !== "string") return false;
  const length = trimmedLength(value);
  return length >= 1 && length <= max;
}

export function isCanvasAskRequest(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "canvas-ask") return false;
  const keys = ["type", "requestId", "canvasId", "nodeId", "question", "quote"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (value.nodeId !== null && !isShortId(value.nodeId)) return false;
  if (!isBoundedText(value.question, ASK_QUESTION_MAX)) return false;
  if (value.quote !== undefined && !isBoundedText(value.quote, ASK_QUOTE_MAX)) return false;
  return true;
}

export function isCanvasAskRequestRecord(value: unknown): value is CanvasAskRequest {
  return isRecord(value) && isCanvasAskRequest(value);
}

export function isCanvasGradeRequest(value: unknown): boolean {
  if (!isRecord(value) || value.type !== "canvas-grade") return false;
  const keys = ["type", "requestId", "canvasId", "nodeId", "answer"];
  if (!Object.keys(value).every((key) => keys.includes(key))) return false;
  if (typeof value.requestId !== "string" || value.requestId.trim() === "") return false;
  if (typeof value.canvasId !== "string" || !isCanvasId(value.canvasId)) return false;
  if (!isShortId(value.nodeId)) return false;
  return isBoundedText(value.answer, GRADE_ANSWER_MAX);
}

export function isCanvasGradeRequestRecord(value: unknown): value is CanvasGradeRequest {
  return isRecord(value) && isCanvasGradeRequest(value);
}

function isAnswerContent(value: unknown): value is CanvasAnswer {
  if (!isRecord(value)) return false;
  if (!isBoundedText(value.question, ASK_QUESTION_MAX)) return false;
  if (value.quote !== undefined && !isBoundedText(value.quote, ASK_QUOTE_MAX)) return false;
  if (typeof value.title !== "string" || value.title.trim() === "") return false;
  if (!Array.isArray(value.paragraphs) || value.paragraphs.length === 0) return false;
  if (!value.paragraphs.every((item) => typeof item === "string" && item.trim() !== "")) return false;
  return true;
}

function isAnswerSource(value: unknown): value is AnswerSource {
  if (!isRecord(value)) return false;
  if (value.node !== null && !isShortId(value.node)) return false;
  if (value.material !== undefined && !isShortId(value.material)) return false;
  if (value.section !== undefined && !isShortId(value.section)) return false;
  return Object.keys(value).every((key) => ["node", "material", "section"].includes(key));
}

export function isAnswerXuegen(value: unknown): value is AnswerXuegen {
  if (!isRecord(value)) return false;
  if (value.kind !== "answer") return false;
  if (!isAnswerContent(value.answer)) return false;
  if (typeof value.summary !== "string" || value.summary.trim() === "") return false;
  if (!isAnswerSource(value.source)) return false;
  if (value.tone !== undefined && !isSectionTone(value.tone)) return false;
  if (typeof value.at !== "string" || value.at === "") return false;
  return true;
}

export function answerXuegenFrom(value: unknown): AnswerXuegen | null {
  return isAnswerXuegen(value) ? value : null;
}

function isGradeVerdict(value: unknown): value is GradeVerdict {
  return value === "right" || value === "partial" || value === "wrong";
}

export function parseCardTries(value: unknown): CardTry[] {
  if (!Array.isArray(value)) return [];
  const out: CardTry[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.answer !== "string" || item.answer.trim() === "") continue;
    if (!isGradeVerdict(item.verdict)) continue;
    if (typeof item.text !== "string" || item.text.trim() === "") continue;
    if (typeof item.at !== "string" || item.at === "") continue;
    out.push({ answer: item.answer, verdict: item.verdict, text: item.text, at: item.at });
  }
  return out.slice(-CARD_TRIES_MAX);
}

export function answerMarkdown(answer: CanvasAnswer): string {
  const lines = [`## ${answer.title}`, "", `> 问：${answer.question}`];
  if (answer.quote !== undefined) lines.push(`> 引用：${answer.quote}`);
  lines.push("", answer.paragraphs.join("\n\n"));
  return lines.join("\n");
}

function visibleLength(text: string): number {
  return [...text.replace(/\s/g, "")].length;
}

export function estimateAnswerHeight(input: {
  question: string;
  quote?: string;
  paragraphs: readonly string[];
}): number {
  const charsPerLine = 22;
  const lineHeight = 22;
  const paragraphGap = 8;
  let lines = 0;
  for (const paragraph of input.paragraphs) {
    lines += Math.max(1, Math.ceil(visibleLength(paragraph) / charsPerLine));
  }
  const questionLines = Math.max(1, Math.ceil(visibleLength(input.question) / charsPerLine));
  const quoteLines = input.quote === undefined ? 0 : Math.max(1, Math.ceil(visibleLength(input.quote) / charsPerLine));
  const gaps = Math.max(0, input.paragraphs.length - 1);
  return 120 + (questionLines + quoteLines) * lineHeight + lines * lineHeight + gaps * paragraphGap;
}

export function buildAnswerNode(input: {
  id: string;
  x: number;
  y: number;
  height: number;
  question: string;
  quote?: string;
  title: string;
  paragraphs: string[];
  summary: string;
  source: AnswerSource;
  tone?: SectionTone;
  at: string;
}): CanvasDocNode {
  const answer: CanvasAnswer = {
    question: input.question,
    ...(input.quote !== undefined ? { quote: input.quote } : {}),
    title: input.title,
    paragraphs: input.paragraphs,
  };
  const source: AnswerSource = {
    node: input.source.node,
    ...(input.source.material !== undefined ? { material: input.source.material } : {}),
    ...(input.source.section !== undefined ? { section: input.source.section } : {}),
  };
  const xuegen: AnswerXuegen = {
    kind: "answer",
    answer,
    summary: clip(input.summary, ANSWER_SUMMARY_MAX),
    source,
    ...(input.tone !== undefined ? { tone: input.tone } : {}),
    at: input.at,
  };
  return {
    id: input.id,
    type: "text",
    x: Math.round(input.x),
    y: Math.round(input.y),
    width: ANSWER_CARD_WIDTH,
    height: Math.round(input.height),
    text: answerMarkdown(answer),
    xuegen,
  };
}

export function answerMaterialOf(
  doc: CanvasDoc,
  node: CanvasDocNode,
): { material?: string; section?: string } {
  const answer = answerXuegenFrom(node.xuegen);
  if (answer !== null) {
    return {
      ...(answer.source.material !== undefined ? { material: answer.source.material } : {}),
      ...(answer.source.section !== undefined ? { section: answer.source.section } : {}),
    };
  }
  const seen = new Set<string>();
  const currentId: string | null = node.id;
  while (currentId !== null && !seen.has(currentId)) {
    seen.add(currentId);
    const current = doc.nodes.find((item) => item.id === currentId);
    if (current === undefined) break;
    if (current.xuegen.kind === "card") {
      const source = current.xuegen.source;
      if (!isRecord(source)) return {};
      return {
        ...(typeof source.material === "string" ? { material: source.material } : {}),
        ...(typeof source.section === "string" ? { section: source.section } : {}),
      };
    }
    const found = answerXuegenFrom(current.xuegen);
    if (found !== null) {
      return {
        ...(found.source.material !== undefined ? { material: found.source.material } : {}),
        ...(found.source.section !== undefined ? { section: found.source.section } : {}),
      };
    }
    break;
  }
  return {};
}

export function answerRectsFor(
  doc: CanvasDoc,
  materialId: string,
  sectionId?: string,
): PlacementRect[] {
  const out: PlacementRect[] = [];
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "answer") continue;
    const source = answerMaterialOf(doc, node);
    if (source.material !== materialId) continue;
    if (sectionId !== undefined && source.section !== sectionId) continue;
    out.push({ x: node.x, y: node.y, w: node.width, h: node.height });
  }
  return out;
}
