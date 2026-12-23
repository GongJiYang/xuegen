import { learningPromptKeys, normalizeLearning, type LearningSettings } from "../../shared/learning-flow/settings.js";

export const CANVAS_ASK_SYSTEM_PROMPT = `读者正在画布上看一张讲书的卡片，问了一个问题。你来回答，回答会变成一张小卡，连在那张卡旁边。

- 第一句直接回答问题，不铺垫，不说「好问题」，不复述问题。
- 用大白话，80–250 个汉字，最多 4 段；能用一个小例子说清就用例子，优先接着原来那张卡里的例子讲。
- 依据是这张卡和给你的原文。原文没有讲到的，照样回答，但第一段开头写「原文没讲，这是补充：」；一部分有一部分没有，就在没有的那句开头写「（补充）」。拿不准就直说拿不准，不编。不要专门写一段说原文没提到什么。直接对读者说话，用「你」。
- 读者的理解有错时，先指出错在哪，再说对的。
- 不要把原来那张卡重讲一遍，不出题，不说「如果还有问题」。
- 数学用 $…$，单独一行用 $$…$$，不用 \\( \\) 和 \\[ \\]。代码、变量名用反引号，两行以上用代码块。
- 标题：不超过 16 个字，看标题就知道回答的是什么，不要写成问句的复述。

只输出 JSON：{"title":"","paragraphs":["",""],"summary":"不超过 50 字的结论"}
`;

export interface AskPromptInput {
  context: string;
  question: string;
  quote?: string;
  settings: LearningSettings;
}

export function askSystemPrompt(settings: LearningSettings): string {
  const depth = learningPromptKeys(normalizeLearning(settings), ["depth"]);
  return depth === null ? CANVAS_ASK_SYSTEM_PROMPT : `${CANVAS_ASK_SYSTEM_PROMPT}\n\n${depth}`;
}

export function askPrompt(input: AskPromptInput): { systemPrompt: string; user: string } {
  const parts: string[] = [];
  if (input.context.trim() !== "") parts.push(input.context);
  if (input.quote !== undefined) parts.push(`读者选中的这句话：${input.quote}`);
  parts.push(`读者的问题：${input.question}`);
  parts.push(
    `只输出一个 JSON 对象，不要代码块，不要别的字：
{"title":"不超过 16 个字的标题","paragraphs":["第一段","第二段"],"summary":"不超过 50 字的结论"}`,
  );
  return { systemPrompt: askSystemPrompt(input.settings), user: parts.join("\n\n") };
}
