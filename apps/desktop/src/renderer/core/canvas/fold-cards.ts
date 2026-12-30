import type { PageRange } from "@shared/book-pages.js";
import { pagesLabel } from "@shared/book-pages.js";
import type { CanvasDoc } from "@shared/canvas-doc.js";
import { lessonContentOf, type LessonCardContent } from "@shared/canvas-lesson-content.js";
import { withActionMarker } from "../chat/action-marker.js";
import { strings } from "../strings.js";
import { materialOf } from "./material-view.js";

function sectionRangeOf(doc: CanvasDoc, materialId: string, sectionId: string): PageRange | undefined {
  const node = doc.nodes.find((item) => item.id === materialId);
  const material = node === undefined ? null : materialOf(node);
  const section = material?.sections.find((item) => item.id === sectionId);
  if (section?.from === undefined) return undefined;
  return { from: section.from, to: section.to ?? section.from };
}

function cardPagesOf(doc: CanvasDoc, card: LessonCardContent): string | undefined {
  const format = card.materialFormat;
  if (format === undefined) return undefined;
  const range =
    card.data.card.pages ?? sectionRangeOf(doc, card.data.source.material, card.data.source.section);
  if (range === undefined) return undefined;
  return pagesLabel({ format, pageOffset: card.pageOffset, range });
}

function cleanInline(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function foldCardsPrompt(doc: CanvasDoc, key: string): string {
  const entry = doc.xuegen.lessons?.[key];
  if (entry === undefined) return "";
  const content = lessonContentOf(doc, key);
  const slug = entry.course;
  const courseName = entry.courseTitle?.trim() || slug;
  const topic = entry.topic.trim();
  const hasBook = entry.sections.length > 0;
  const topicPart = topic === "" ? "" : `（${topic}）`;
  const draft = strings.cards.draftPrompt;
  const tail = draft.slice(draft.indexOf("："));
  const source = hasBook ? tail : tail.replace(/先从.*?列出/, "先从这几张讲解卡列出");
  const first = `/skill:wiki-save 按「课程卡」起草 ${courseName} ${entry.lesson}${topicPart}的卡${source}`;
  const lines = [first, "这一节在画布上讲了："];
  for (const card of content.cards) {
    const pages = hasBook ? cardPagesOf(doc, card) : undefined;
    const title = cleanInline(card.data.card.title);
    lines.push(`- 第 ${card.data.card.n} 张 · ${title}${pages === undefined ? "" : `（${pages}）`}`);
  }
  if (content.left.length > 0) {
    lines.push(`还没讲完的小节：${content.left.map(cleanInline).join("、")}（没讲到的不出卡）`);
  }
  const record = entry.finish?.record ?? "";
  if (record !== "") lines.push(`学习记录：wiki/courses/${slug}.md 的 ${record}`);
  return withActionMarker(lines.join("\n"), "cards", { slug, title: courseName });
}
