/**
 * 读书重设计（reading-redesign-1203）里发给总控的话：论文代读 / 自己读、
 * 代读书写今天要点、加论文、找论文。每条都带 `ask` 标记，总控会先确认再动文件。
 */

import type { PaperPriority, ShelfCards } from "@shared/shelf-reading.js";
import { withActionMarker } from "../chat/action-marker.js";

/** 优先级在界面上的字（U2b 也用）。 */
export const PAPER_PRIORITY_WORDS: Record<PaperPriority, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

export interface AskPaper {
  slug: string;
  title: string;
}

/** 论文「代读」：学根一次读完、写五栏要点（reading 技能「论文 · 代读」）。 */
export function proxyPaperPrompt(paper: AskPaper): string {
  const text =
    `/skill:reading 代读这篇论文：《${paper.title}》（论文 ${paper.slug}）。` +
    "按 reading 技能「论文 · 代读」做：读完全文，写五栏要点，papers done --mode proxy；对话里只回一句「要点写好了」。";
  return withActionMarker(text, "ask", { slug: paper.slug, title: paper.title });
}

/** 论文「自己读」：开陪读。 */
export function selfPaperPrompt(paper: AskPaper): string {
  const text =
    `/skill:reading 陪我读这篇论文：《${paper.title}》（论文 ${paper.slug}）。` +
    "照「陪读」做；我说读完了再按「论文 · 自己读」写五栏要点、papers done --mode self，请我核对。";
  return withActionMarker(text, "ask", { slug: paper.slug, title: paper.title });
}

/** 代读书「写今天的要点」。 */
export function digestTodayPrompt(book: { slug: string; short: string }): string {
  const text =
    `/skill:reading 写今天的要点：《${book.short}》（书房 ${book.slug}）。` +
    "按 reading 技能「代读：写今天的要点」做；对话里只回一句「要点写好了」。";
  return withActionMarker(text, "ask", { slug: book.slug, title: book.short });
}

export interface AddPaperRequest {
  link: string;
  priority: PaperPriority;
  cards: ShelfCards;
}

/** 「加论文」表单。 */
export function addPaperPrompt(request: AddPaperRequest): string {
  const cards = request.cards === "on" ? "开" : "关";
  const text =
    `/skill:reading 收一篇论文进书房待读：${request.link}。` +
    `优先级 ${PAPER_PRIORITY_WORDS[request.priority]}，做卡 ${cards}。` +
    "按 reading 技能「论文 · 收进来」做：只收进来，不读。";
  return withActionMarker(text, "ask");
}

/** 「找论文」：topic 为空就请用户说方向。 */
export function findPapersPrompt(topic: string): string {
  const text =
    topic.trim() === ""
      ? "/skill:reading 我想找论文。先问我想找什么方向。"
      : `/skill:reading 找几篇论文：${topic}。用 arXiv 工具搜，列 3–5 篇（标题、年份、一句话），我说收哪篇再收。`;
  return withActionMarker(text, "ask");
}
