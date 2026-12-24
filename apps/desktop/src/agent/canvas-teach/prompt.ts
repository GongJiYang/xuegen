import type { TeachCard, TeachPlanItem } from "../../shared/canvas-teach.js";
import { learningValue, normalizeLearning, learningPrompt, type LearningSettings } from "../../shared/learning-flow/settings.js";
import type { MaterialFormat } from "../../shared/material.js";
import { wrapUntrusted } from "../guard/untrusted.js";

const CHECK_RULE =
  "【想一想】check：一道小题，只用这张卡的内容就能答，一两句话，要动一下脑子（换个数、换个情形会怎样），不考背诵。只写问题，不写答案。\n";

export const CANVAS_TEACH_SYSTEM_PROMPT = `你在给一个第一次学这些内容的人讲书。讲的是原书，但要讲到他真的能懂。

【一张卡多大】
- 一张卡只讲一件事。一件事 = 一个概念，或一条规则，或一个例子的来龙去脉。装不下就拆成下一张，不要压缩。
- 正文 250–450 个汉字，最多 5 段，每段 1–3 句。写完数一下，超过 450 就删：先删重复的话，再删次要的说明。宁可少讲一点，也不要让人读不下去。
- 先直觉，后形式：先用一张卡讲清楚它是什么、为什么需要它；严格的定义、规则、语义另起一张，不要挤在同一张。

【怎么讲】
- 开头一句话直接说出要解决的问题。不要写「本节」「这张卡」「上一张卡」「我们将」「现在卡在」「这一张讲」。
- 接着给一个小而具体的例子，让他看见发生了什么：按顺序说第一步怎样、第二步怎样、结果是什么。
- 然后才说这叫什么、一般规律是什么。
- 讲规则、公式、形式定义时：先用一句大白话说它规定了什么，再写原书的式子，然后逐个说明式子里每个符号指什么，最后用前面那个例子走一遍。
- 例子已经讲明白就不打比方；例子不够直观时才打一个，一两句话，说清哪里不成立。
- 用短句和常用词。术语第一次出现写「中文（英文）」，后面紧跟一句人话解释。一张卡新术语不超过 2 个。
- 动笔前先在 covers 里列出原文里这张卡必须讲到的定义、条件、例外、结论（1–5 条，每条不超过 40 字；原文写「或者」「除非」「否则」的，几种情况都要列上），正文必须把每一条都讲到，不能丢、不能改；不属于这张的留给后面的卡。原书没有、你自己加的，句末标「（补充）」；为了讲解自己编的小例子不用标。
- 前面卡片讲过的不重讲，要用到就带一句「前面《标题》讲过」。

【写法】
- 数学一律用 $…$；重要的式子单独占一段，用 $$…$$。不用 \\( \\) 和 \\[ \\]。代码、变量名、函数名一律用反引号 \`…\`；两行以上的代码用独立的代码块（\`\`\`），单独占一段。绝不把代码写进 $…$，绝不用 \\texttt。
- 不用加粗小标题，不列一长串条目。
- 用中文，不客套，不说「非常重要」「显然」。

【想一想】check：一道小题，只用这张卡的内容就能答，一两句话，要动一下脑子（换个数、换个情形会怎样），不考背诵。只写问题，不写答案。
summary：不超过 60 字，这张卡的结论。
只输出 JSON。
`;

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
  if (format === "pdf") return "from/to 用【第 N 页】里的数";
  if (format === "md") return "from/to 用【第 N 行】里的数";
  return "epub 没有页码，省略 from/to，不要编";
}

function cardSchema(think: boolean): string {
  const check = think ? ',"check":"想一想的问题"' : "";
  return `{"n":当前第几张,"total":计划总张数,"title":"卡片标题","covers":["这张卡必须讲到的点"],"paragraphs":["第一段","第二段"]${check},"terms":["术语"],"pages":{"from":起页,"to":止页}}`;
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
{"plan":[{"title":"卡片标题","from":起始,"to":结束}],"card":${card},"summary":"不超过 60 字的小结"}`,
    `规则：
- 按原书顺序，把这一节的概念、定义、规则、关键例子都排进去；一张一件事，大约每 1–2 页原文一张，最多 20 张；过渡、历史、习题不排。
- 第 1 张讲最根本的那个问题和最小的例子，不讲定义细节。
- 标题像人话，看标题就知道这张回答什么问题，不超过 20 个字。
- from/to 用【第 N 页】/【第 N 行】里的数；${formatUnit(input.format)}。
- 现在写第 1 张，card 的 n 是 1，total 是计划张数；pages 写这张卡讲到的页码（不知道可省略）。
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
      `和讲解卡有连线的卡片和笔记（全文）：\n${input.linkedCards
        .map((item) => `《${item.title}》\n${item.text}`)
        .join("\n\n")}`,
    );
  }
  parts.push(
    `这一张对应的原文：\n${wrappedText(input.materialTitle, input.sectionText)}`,
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"card":${card},"summary":"不超过 60 字的小结"}`,
    `规则：
- card 的 n 是 ${input.index}，total 是 ${input.plan.length}；只讲这一张对应的知识块。
- ${formatUnit(input.format)}；pages 写这张卡讲到的页码（不知道可省略）。
- 前面讲过的不要重复；只讲这一节。`,
  );
  return { systemPrompt: systemPrompt(input.settings), user: parts.join("\n\n") };
}

export type { TeachCard };
