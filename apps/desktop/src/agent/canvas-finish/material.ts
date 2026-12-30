import type { CanvasLessonEntry } from "../../shared/canvas-doc.js";
import type { CardTry, GradeVerdict } from "../../shared/canvas-ask.js";
import type { LessonReview } from "../../shared/lesson-calls.js";
import type { LessonCardView } from "../../shared/lesson-card.js";
import type {
  LessonAskContent,
  LessonCardContent,
  LessonContent,
  LessonSectionProgress,
} from "../../shared/canvas-lesson-content.js";
import { pagesLabel } from "../../shared/book-pages.js";
import { cardMarkdown } from "../lecture-raw.js";

const ACTION_MARKER = /⟦xuegen:[^⟧]*⟧/g;
const HEADING_LINE = /^(\s{0,3})(#{1,6})(\s|$)/;
const VERDICT_LABEL: Record<GradeVerdict, string> = {
  right: "对",
  partial: "部分对",
  wrong: "再想想",
};

interface CardGroup {
  key: string;
  title: string;
  cards: LessonCardContent[];
}

function escapeHeadings(text: string): string {
  return text
    .replace(ACTION_MARKER, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(HEADING_LINE, "$1\\$2$3"))
    .join("\n");
}

function cleanBlock(text: string): string {
  return escapeHeadings(text).trim();
}

function cleanInline(text: string): string {
  return cleanBlock(text).replace(/\n/g, " ");
}

function indentContinuation(text: string, indent: string): string {
  return text.replace(/\n/g, `\n${indent}`);
}

function cleanReview(review: LessonReview): LessonReview {
  return {
    ...review,
    issues: review.issues.map((issue) => ({
      claim: cleanInline(issue.claim),
      book: cleanInline(issue.book),
      fix: cleanInline(issue.fix),
    })),
    ...(review.reason !== undefined ? { reason: cleanBlock(review.reason) } : {}),
  };
}

function cardViewOf(card: LessonCardContent): LessonCardView {
  const data = card.data;
  return {
    n: data.card.n,
    ...(data.card.total !== undefined ? { total: data.card.total } : {}),
    title: cleanInline(data.card.title),
    covers: data.card.covers,
    paragraphs: data.card.paragraphs.map(cleanBlock),
    ...(data.card.check !== undefined ? { check: cleanBlock(data.card.check) } : {}),
    terms: data.card.terms,
    ...(data.card.pages !== undefined ? { pages: data.card.pages } : {}),
    ...(data.review !== undefined ? { review: cleanReview(data.review) } : {}),
  };
}

function triesMarkdown(tries: readonly CardTry[]): string | null {
  if (tries.length === 0) return null;
  const lines = ["#### 用户的作答", ""];
  tries.forEach((item, index) => {
    if (index > 0) lines.push("");
    lines.push(`**第 ${index + 1} 次 · ${VERDICT_LABEL[item.verdict]}**`);
    lines.push(`你的答案：${indentContinuation(cleanBlock(item.answer), "  ")}`);
    lines.push(`批语：${indentContinuation(cleanBlock(item.text), "  ")}`);
  });
  return lines.join("\n");
}

function askMarkdown(ask: LessonAskContent, cardId: string): string[] {
  const lines = [`**${ask.parentId === cardId ? "提问" : "追问"}**`];
  if (ask.answer.quote !== undefined) {
    lines.push(`引用：${indentContinuation(cleanBlock(ask.answer.quote), "  ")}`);
  }
  lines.push(`用户问：${indentContinuation(cleanInline(ask.answer.question), "  ")}`);
  lines.push(`学根答：${cleanInline(ask.answer.title)}`);
  for (const paragraph of ask.answer.paragraphs) {
    lines.push(indentContinuation(cleanBlock(paragraph), "  "));
  }
  return lines;
}

function asksMarkdown(asks: readonly LessonAskContent[], cardId: string): string | null {
  if (asks.length === 0) return null;
  const blocks = asks.map((ask) => askMarkdown(ask, cardId).join("\n"));
  return ["#### 用户的提问（学根回答的，不是答题）", "", blocks.join("\n\n")].join("\n");
}

function cardPagesLabel(card: LessonCardContent): string | undefined {
  const pages = card.data.card.pages;
  if (pages === undefined || card.materialFormat === undefined) return undefined;
  return pagesLabel({
    format: card.materialFormat,
    pageOffset: card.pageOffset,
    range: pages,
  });
}

function cardBlockOf(card: LessonCardContent): string {
  const parts = [cardMarkdown(cardViewOf(card), cardPagesLabel(card))];
  const tries = triesMarkdown(card.tries);
  if (tries !== null) parts.push(tries);
  const asks = asksMarkdown(card.asks, card.nodeId);
  if (asks !== null) parts.push(asks);
  return parts.join("\n\n");
}

function noBookGroups(content: LessonContent, entry: CanvasLessonEntry): CardGroup[] {
  if (content.cards.length === 0) return [];
  const title = entry.topic.trim() !== "" ? entry.topic : entry.lesson;
  return [{ key: "lesson", title: cleanInline(title), cards: [...content.cards] }];
}

function cardGroupsOf(content: LessonContent, entry: CanvasLessonEntry): CardGroup[] {
  if (entry.sections.length === 0) return noBookGroups(content, entry);
  const groups: CardGroup[] = [];
  const byKey = new Map<string, CardGroup>();
  const used = new Set<string>();
  const sectionKey = (material: string, section: string): string => `${material}\u0000${section}`;
  for (const section of entry.sections) {
    const key = sectionKey(section.material, section.section);
    const cards = content.cards.filter(
      (card) =>
        !used.has(card.nodeId) &&
        card.data.source.material === section.material &&
        card.data.source.section === section.section,
    );
    if (cards.length === 0) continue;
    for (const card of cards) used.add(card.nodeId);
    const group: CardGroup = { key, title: cleanInline(section.label), cards };
    groups.push(group);
    if (!byKey.has(key)) byKey.set(key, group);
  }
  for (const card of content.cards) {
    if (used.has(card.nodeId)) continue;
    used.add(card.nodeId);
    const key = sectionKey(card.data.source.material, card.data.source.section);
    const existing = byKey.get(key);
    if (existing !== undefined) {
      existing.cards.push(card);
      continue;
    }
    const fallback = card.data.source.title.trim() !== "" ? card.data.source.title : entry.lesson;
    const group: CardGroup = { key, title: cleanInline(fallback), cards: [card] };
    groups.push(group);
    byKey.set(key, group);
  }
  return groups;
}

function progressLabel(progress: LessonSectionProgress): string {
  const label = cleanInline(progress.label);
  if (progress.done) return label;
  if (progress.cards === 0) return `${label}（没讲）`;
  return `${label}（讲了 ${progress.cards} 张，计划 ${progress.planned} 张）`;
}

function taughtLabels(content: LessonContent, entry: CanvasLessonEntry): string[] {
  if (content.sections !== undefined) return content.sections.map(progressLabel);
  if (entry.sections.length === 0) {
    if (content.left.length > 0) return [];
    const label = entry.topic.trim() !== "" ? entry.topic : entry.lesson;
    return [cleanInline(label)];
  }
  return entry.sections
    .filter((section) => !content.left.includes(section.label))
    .map((section) => cleanInline(section.label));
}

function introMarkdown(content: LessonContent, entry: CanvasLessonEntry, finishedOn: string | undefined): string {
  const taught = taughtLabels(content, entry);
  const left = content.left.map(cleanInline);
  const missing = content.missing.map(cleanInline);
  const lines = [
    ...(finishedOn !== undefined && finishedOn.trim() !== "" ? [`学完日期：${cleanInline(finishedOn)}`] : []),
    `课次：${cleanInline(entry.lesson)}`,
    `主题：${cleanInline(entry.topic)}`,
    `讲了的小节：${taught.length > 0 ? taught.join("、") : "无"}`,
    `还没讲完的小节：${left.length > 0 ? left.join("、") : "无"}`,
    `没对上原书：${missing.length > 0 ? missing.join("、") : "无"}`,
  ];
  if (!content.answered) lines.push("", "这一节没有答题");
  return lines.join("\n");
}

export function lessonMaterialMarkdown(
  content: LessonContent,
  entry: CanvasLessonEntry,
  finishedOn?: string,
): string {
  const blocks = [introMarkdown(content, entry, finishedOn)];
  for (const group of cardGroupsOf(content, entry)) {
    blocks.push(`## ${group.title}`);
    for (const card of group.cards) blocks.push(cardBlockOf(card));
  }
  return `${blocks.join("\n\n")}\n`;
}
