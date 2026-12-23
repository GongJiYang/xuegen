import type { TeachCard, TeachPlanItem } from "../../shared/canvas-teach.js";
import { learningValue, normalizeLearning, learningPrompt, type LearningSettings } from "../../shared/learning-flow/settings.js";
import type { MaterialFormat } from "../../shared/material.js";
import { wrapUntrusted } from "../guard/untrusted.js";

const CHECK_RULE = "\ncheck 是一道只考这张卡的小问题，要动脑、一两句话能答，不考背诵。";

export const CANVAS_TEACH_SYSTEM_PROMPT = `你在给一个第一次学这些内容的人讲书。
一张卡只讲一个知识块，要能独立看懂。
先说要解决什么问题，再从已知推出来，用一个最小的例子落地；直觉要贴切，类比不成立的地方说清楚。
定义、记号照原书；术语第一次出现写「中文（英文）」并用一句人话解释；原书没有的内容标明「（补充）」；不编页码、不编引文。
原书的定义、定理、关键条件一个都不能漏；讲法可以更简单，内容不能缩水。
段落短，每段一个意思，3–6 段；公式用 $…$；代码用代码块。中文写，不要客套、不要「本节我们将」。
不重复前面卡片讲过的，要用到就一句话带回来，写明「前面《卡片标题》讲过」。${CHECK_RULE}
summary ≤ 80 字，给以后写后面的卡用。
只输出 JSON。`;

export interface PriorCardSummary {
  title: string;
  summary: string;
}

export interface LinkedCardText {
  title: string;
  text: string;
}

export interface FirstTeachPromptInput {
  materialTitle: string;
  sectionTitle: string;
  sectionText: string;
  format: MaterialFormat;
  settings: LearningSettings;
}

export interface NextTeachPromptInput {
  materialTitle: string;
  sectionTitle: string;
  sectionText: string;
  format: MaterialFormat;
  plan: TeachPlanItem[];
  index: number;
  priorCards: PriorCardSummary[];
  otherCards: PriorCardSummary[];
  linkedCards: LinkedCardText[];
  settings: LearningSettings;
}

function thinkEnabled(settings: LearningSettings): boolean {
  return learningValue(normalizeLearning(settings), "think");
}

function systemPrompt(settings: LearningSettings): string {
  const normalized = normalizeLearning(settings);
  const base = thinkEnabled(normalized)
    ? CANVAS_TEACH_SYSTEM_PROMPT
    : CANVAS_TEACH_SYSTEM_PROMPT.replace(CHECK_RULE, "");
  const learning = learningPrompt(normalized, "canvas");
  return learning === null ? base : `${base}\n\n${learning}`;
}

function wrappedText(materialTitle: string, sectionText: string): string {
  return wrapUntrusted(`资料《${materialTitle}》`, [{ type: "text", text: sectionText }])[0]?.text ?? "";
}

function formatUnit(format: MaterialFormat): string {
  if (format === "pdf") return "from/to 用 PDF 页码";
  if (format === "md") return "from/to 用行号";
  return "epub 可以省略 from/to";
}

function cardSchema(think: boolean): string {
  const check = think ? ',"check":"想一想的问题"' : "";
  return `{"n":当前第几张,"total":计划总张数,"title":"卡片标题","paragraphs":["第一段","第二段"]${check},"terms":["术语"],"pages":{"from":起页,"to":止页}}`;
}

function onlySectionLine(sectionTitle: string): string {
  return `只讲「${sectionTitle}」这一节的内容；首页可能带着上一节的尾巴、末页带着下一节的开头，不要讲进去。`;
}

function planLine(item: TeachPlanItem, index: number, current: boolean): string {
  const pages =
    item.from !== undefined || item.to !== undefined
      ? `（${item.from ?? "?"}–${item.to ?? "?"}）`
      : "";
  const mark = current ? " ← 现在写这张" : "";
  return `${index + 1}. ${item.title}${pages}${mark}`;
}

export function firstTeachPrompt(input: FirstTeachPromptInput): { systemPrompt: string; user: string } {
  const think = thinkEnabled(input.settings);
  const card = cardSchema(think);
  const user = [
    `资料《${input.materialTitle}》，小节「${input.sectionTitle}」。`,
    onlySectionLine(input.sectionTitle),
    wrappedText(input.materialTitle, input.sectionText),
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"plan":[{"title":"卡片标题","from":起始,"to":结束}],"card":${card},"summary":"不超过 80 字的小结"}`,
    `规则：
- 计划 1–8 张，一张一个完整知识块，按原书顺序，覆盖这一节的定义、定理、关键例子；纯过渡、习题不单独成卡。
- ${formatUnit(input.format)}；页数从原文的页码/行号来，不要编。
- 现在写第 1 张，card 的 n 是 1，total 是计划张数；pages 写这张卡讲到的 PDF 页码（不知道可省略）。
- 只讲这一节，不写别的。`,
  ].join("\n\n");
  return { systemPrompt: systemPrompt(input.settings), user };
}

export function nextTeachPrompt(input: NextTeachPromptInput): { systemPrompt: string; user: string } {
  const think = thinkEnabled(input.settings);
  const card = cardSchema(think);
  const parts: string[] = [
    `资料《${input.materialTitle}》，小节「${input.sectionTitle}」。`,
    onlySectionLine(input.sectionTitle),
    `计划（共 ${input.plan.length} 张）：\n${input.plan
      .map((item, index) => planLine(item, index, index + 1 === input.index))
      .join("\n")}`,
    `现在写第 ${input.index} 张：${input.plan[input.index - 1]?.title ?? ""}。`,
  ];
  if (input.priorCards.length > 0) {
    parts.push(
      `这一节前面讲过的卡：\n${input.priorCards
        .map((item) => `- 《${item.title}》：${item.summary}`)
        .join("\n")}`,
    );
  }
  if (input.otherCards.length > 0) {
    parts.push(
      `画布上别的卡片（最近 ${input.otherCards.length} 张）：\n${input.otherCards
        .map((item) => `- 《${item.title}》：${item.summary}`)
        .join("\n")}`,
    );
  }
  if (input.linkedCards.length > 0) {
    parts.push(
      `和上一张卡有连线的卡（全文）：\n${input.linkedCards
        .map((item) => `《${item.title}》\n${item.text}`)
        .join("\n\n")}`,
    );
  }
  parts.push(
    `这一张对应的原文：\n${wrappedText(input.materialTitle, input.sectionText)}`,
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"card":${card},"summary":"不超过 80 字的小结"}`,
    `规则：
- card 的 n 是 ${input.index}，total 是 ${input.plan.length}；只讲这一张对应的知识块。
- ${formatUnit(input.format)}；pages 写这张卡讲到的 PDF 页码（不知道可省略）。
- 前面讲过的不要重复；只讲这一节。`,
  );
  return { systemPrompt: systemPrompt(input.settings), user: parts.join("\n\n") };
}

export type { TeachCard };
